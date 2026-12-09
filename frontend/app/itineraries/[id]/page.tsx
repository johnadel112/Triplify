import { notFound } from "next/navigation";
import { CloneItinerary } from "@/components/itineraries/clone-itinerary";
import { FavouriteButton } from "@/components/favourite-button";
import { ReportButton } from "@/components/report-dialog";
import { Badge, Breadcrumbs, EmptyState, PageContainer } from "@/components/ui";
import { itinerariesApi } from "@/lib/itineraries";
import { getPublicItinerary, OBJECT_ID, PublicApiError } from "@/lib/public-server";

// ISR: a public itinerary is rendered on its first visit, served from cache,
// and regenerated in the background at most once a minute. Cloning, the
// favourite heart and reporting are client components inside the page.
export const revalidate = 60;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ id: string }> };

async function load(params: Props["params"]) {
  const { id } = await params;
  if (!OBJECT_ID.test(id)) notFound();
  try {
    return await getPublicItinerary(id);
  } catch (e) {
    // Private, hidden and deleted itineraries all answer 404.
    if (e instanceof PublicApiError && e.status === 404) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: Props) {
  const itinerary = await load(params);
  const days = `${itinerary.days.length} ${itinerary.days.length === 1 ? "day" : "days"}`;
  const where = itinerary.countries.length ? ` in ${itinerary.countries.join(", ")}` : "";
  const description = (itinerary.description?.trim() || `A ${days} travel itinerary${where}, starting ${itinerary.startDate}.`).slice(0, 160);
  const title = `${itinerary.title} — Public itinerary`;
  return { title, description, openGraph: { title, description, type: "article" as const } };
}

export default async function PublicItineraryDetailPage({ params }: Props) {
  const itinerary = await load(params);
  return (
    <PageContainer>
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Public itineraries", href: "/itineraries" },
          { label: itinerary.title },
        ]}
      />
      <div className="stack">
        <section className="card">
          <div className="card-header">
            <div>
              <h1>{itinerary.title}</h1>
              <p>
                Starts {itinerary.startDate} · {itinerary.days.length}{" "}
                {itinerary.days.length === 1 ? "day" : "days"}
                {itinerary.countries.length > 0 ? ` · ${itinerary.countries.join(", ")}` : ""}
              </p>
            </div>
            <div className="card-header-actions">
              <Badge>Public</Badge>
              <FavouriteButton type="ITINERARY" targetId={itinerary._id} title={itinerary.title} />
              <ReportButton type="ITINERARY" id={itinerary._id} authorId={String(itinerary.userId)} />
            </div>
          </div>

          {itinerary.description && <p>{itinerary.description}</p>}
          {itinerary.clonedFrom && (
            <p>Originally created by {itinerary.clonedFrom.originalAuthorName}</p>
          )}

          <CloneItinerary
            itineraryId={itinerary._id}
            title={itinerary.title}
            startDate={itinerary.startDate}
          />
        </section>

        <section className="stack">
          <h2>Day-by-day plan</h2>
          {itinerary.days.length === 0 ? (
            <EmptyState>No days listed in this itinerary.</EmptyState>
          ) : (
            itinerary.days.map((day) => (
              <article key={day._id} className="card">
                <h3>
                  Day {day.dayNumber} · {day.date} — {day.cityName || day.cityCode.toUpperCase()}
                </h3>
                {day.theme && <p>Theme: {day.theme}</p>}
                {day.activities.length === 0 ? (
                  <p>No activities listed for this day.</p>
                ) : (
                  <ul className="stack">
                    {day.activities.map((act) => (
                      <li key={act._id}>
                        <strong>
                          {act.time ? `${act.time} — ` : ""}
                          {act.title}
                        </strong>
                        {act.location ? ` (${act.location})` : ""}
                        {typeof act.cost === "number" ? ` · ${act.cost} ${act.currency || "USD"}` : ""}
                        {act.description && <p>{act.description}</p>}
                        {act.images && act.images.length > 0 && (
                          <div className="actions">
                            {act.images.map((img) => (
                              // eslint-disable-next-line @next/next/no-img-element -- served by the backend through the /api proxy
                              <img
                                key={img._id}
                                src={itinerariesApi.getActivityMediaUrl(img.filename, false)}
                                alt={img.originalName || act.title}
                                width={120}
                                height={80}
                                loading="lazy"
                              />
                            ))}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))
          )}
        </section>
      </div>
    </PageContainer>
  );
}
