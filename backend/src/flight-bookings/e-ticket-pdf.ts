import PDFDocument from 'pdfkit';

/** FLT-23: what the e-ticket PDF shows; the shape FlightBookingsService.eTicket returns. */
export interface ETicket {
  reference: string;
  passengers: { name: string; type: string; extraBaggageKg?: number; extraBags: number }[];
  legs: {
    flightNumber: string;
    cabinClass: string;
    selectedSeats: string[];
    from: string;
    to: string;
    departureUtc: Date;
    arrivalUtc: Date;
    departureLocal?: string;
    arrivalLocal?: string;
    departureTimeZone: string | null;
    arrivalTimeZone: string | null;
    freeBags: number | null;
    maxBagWeightKg: number | null;
  }[];
  totalPaid: number;
  currency: string;
  issuedAt?: Date;
}

const CABIN: Record<string, string> = {
  economy: 'Economy',
  premiumEconomy: 'Premium Economy',
  business: 'Business',
  first: 'First',
};
const TYPE: Record<string, string> = { adult: 'Adult', child: 'Child', infant: 'Infant (on lap)' };

/** "2027-06-10 11:00 (Africa/Cairo)", falling back to UTC when the zone is unknown. */
function when(local: string | undefined, zone: string | null, utc: Date) {
  if (local && zone) return `${local.replace('T', ' ')} (${zone})`;
  return `${new Date(utc).toISOString().slice(0, 16).replace('T', ' ')} (UTC)`;
}

export function renderETicketPdf(ticket: ETicket): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: { Title: `E-ticket ${ticket.reference}`, Author: 'Triplify' },
    });
    const chunks: Buffer[] = [];
    pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    pdf.fontSize(10).fillColor('#666666').text('TRIPLIFY E-TICKET');
    pdf.moveDown(0.3).fontSize(22).fillColor('#111111').text(`Booking ${ticket.reference}`);
    if (ticket.issuedAt) pdf.fontSize(10).fillColor('#666666').text(`Issued ${new Date(ticket.issuedAt).toISOString().slice(0, 10)}`);
    pdf.fillColor('#111111');

    pdf.moveDown().fontSize(15).text('Flights');
    for (const [i, leg] of ticket.legs.entries()) {
      pdf.moveDown(0.5).fontSize(12).text(
        `${ticket.legs.length > 1 ? (i === 0 ? 'Outbound' : 'Return') + ': ' : ''}${leg.flightNumber}  ${leg.from} to ${leg.to}`,
      );
      pdf.fontSize(10);
      pdf.text(`Departs  ${when(leg.departureLocal, leg.departureTimeZone, leg.departureUtc)}`);
      pdf.text(`Arrives  ${when(leg.arrivalLocal, leg.arrivalTimeZone, leg.arrivalUtc)}`);
      pdf.text(`Cabin  ${CABIN[leg.cabinClass] ?? leg.cabinClass}`);
      pdf.text(`Seats  ${leg.selectedSeats.length ? leg.selectedSeats.join(', ') : 'Not chosen yet'}`);
      if (leg.freeBags !== null)
        pdf.text(
          `Free baggage  ${leg.freeBags} bag${leg.freeBags === 1 ? '' : 's'} per passenger${leg.maxBagWeightKg ? `, up to ${leg.maxBagWeightKg} kg each` : ''}`,
        );
    }

    pdf.moveDown().fontSize(15).text('Passengers');
    pdf.fontSize(10);
    for (const p of ticket.passengers) {
      const extras = [
        p.extraBags ? `${p.extraBags} extra bag${p.extraBags === 1 ? '' : 's'}` : '',
        p.extraBaggageKg ? `${p.extraBaggageKg} kg extra baggage` : '',
      ].filter(Boolean);
      pdf.moveDown(0.3).text(`${p.name}  ·  ${TYPE[p.type] ?? p.type}${extras.length ? `  ·  ${extras.join(', ')}` : ''}`);
    }

    pdf.moveDown().fontSize(12).text(`Total paid  ${ticket.totalPaid.toFixed(2)} ${ticket.currency}`);
    pdf
      .moveDown()
      .fontSize(9)
      .fillColor('#666666')
      .text('Times are local to each airport. Present this e-ticket and a valid passport or ID at check-in.');
    pdf.end();
  });
}
