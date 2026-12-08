"use client";
import Image from "next/image";
import { useState } from "react";
import { Dialog } from "./ui";
import { PanoramaViewer } from "./panorama-viewer";
// Order is layout: the first two are the feature row, the rest the
// three-up row (see .destination-gallery in globals.css).
const destinations = [
  {
    name: "Santorini",
    region: "GREECE · THE CYCLADES",
    image: "/images/santorini.jpg",
    alt: "White terraces above the sea in Santorini, Greece",
    description:
      "Whitewashed terraces. A sea without end. A slower kind of day.",
    story: "Follow the light",
    detail:
      "Imagine mornings overlooking the water and afternoons with nowhere to hurry. This coastal scene is a starting point for your own idea of an island escape.",
    position: "65% center",
    panorama: {
      src: "/panoramas/santorini.jpg",
      place: "Above Imerovigli, Santorini",
      credit: "Anna Tsolidou",
      license: "CC BY-SA 4.0",
      source:
        "https://commons.wikimedia.org/wiki/File:Imerovigli_view_from_drone_-_Santorini.jpg",
      startYaw: 0,
    },
    credit: "Martin Zangerl",
    source: "https://unsplash.com/photos/santorini-greece-BkRyuVMriHM",
  },
  {
    name: "Kyoto",
    region: "JAPAN · KANSAI",
    image: "/images/kyoto.jpg",
    alt: "Vermilion torii gates at Fushimi Inari Taisha in Kyoto, Japan",
    description: "A different rhythm. A sense of discovery.",
    story: "Notice the details",
    detail:
      "A pathway framed by vermilion gates at Fushimi Inari Taisha. An invitation to slow your pace, look a little closer, and let curiosity lead the way.",
    position: "center 40%",
    panorama: {
      src: "/panoramas/kyoto.jpg",
      place: "The Katsura River at Arashiyama, Kyoto",
      credit: "AsPJT",
      license: "CC0",
      source:
        "https://commons.wikimedia.org/wiki/File:Kyoto_Katsura-gawa,_Arashiyama_360-degree.jpg",
      startYaw: 0,
    },
    credit: "Nic Y-C",
    source: "https://unsplash.com/photos/kyoto-eRNWnwY63Cg",
  },
  {
    name: "Lake Como",
    region: "ITALY · THE ITALIAN LAKES",
    image: "/images/lake-como.jpg",
    alt: "Villas and sailboats on Lake Como beneath green mountains",
    description: "Lakeside stillness, framed by mountains.",
    story: "Take the scenic way",
    detail:
      "Water, wooded slopes and elegant waterfronts. Let the setting inspire a journey with room for long conversations and a different view each morning.",
    position: "center",
    panorama: {
      src: "/panoramas/lake-como.jpg",
      place: "The little harbour at Soldino, Laglio",
      credit: "Kaitu",
      license: "CC BY-SA 4.0",
      source:
        "https://commons.wikimedia.org/wiki/File:Fotosfera_dal_porticciolo_di_Soldino_(Laglio).jpg",
      startYaw: 0,
    },
    credit: "Mateo Krossler",
    source:
      "https://unsplash.com/photos/a-scenic-lake-view-with-mountains-and-buildings-XdwS2lY-hz8",
  },
  {
    name: "Wadi Rum",
    region: "JORDAN · THE VALLEY OF THE MOON",
    image: "/images/wadi-rum.jpg",
    alt: "Sandstone outcrops in the Wadi Rum desert, Jordan, under a fiery sunset sky",
    description: "Red sand, vast silence, a sky full of stars.",
    story: "Stay for the stars",
    detail:
      "Sandstone mountains rise from red sand, and at night a desert camp glows beneath the Milky Way. A place to slow down until the only plan is the sunset.",
    position: "center 60%",
    panorama: {
      src: "/panoramas/wadi-rum.jpg",
      place: "A desert camp under the Milky Way, Wadi Rum",
      credit: "Faraheed",
      license: "CC BY-SA 4.0",
      source:
        "https://commons.wikimedia.org/wiki/File:Night_Panorama_in_Wadi_Rum.jpg",
      startYaw: 0,
    },
    credit: "Tijs van Leur",
    source:
      "https://unsplash.com/photos/rocky-desert-landscape-under-orange-sky-9bd6LStI8ug",
  },
  {
    name: "Iceland",
    region: "ICELAND · THE SOUTH COAST",
    image: "/images/iceland.jpg",
    alt: "Aerial view of white surf breaking on a black sand beach in Iceland",
    description: "Black sand, white water, endless light.",
    story: "Go to the edge",
    detail:
      "Volcanic shores where the Atlantic meets the land in long white lines. Let the scale of the place set the pace of your days.",
    position: "center",
    panorama: {
      src: "/panoramas/iceland.jpg",
      place: "Inside Hallgrímskirkja, Reykjavík",
      credit: "Freddy2001",
      license: "CC BY-SA 3.0",
      source:
        "https://commons.wikimedia.org/wiki/File:2017-08-15_Iceland,_Reykjav%C3%ADk,_Hallgr%C3%ADmskirkja,_Panorama_(freddy2001).jpg",
      startYaw: 0,
    },
    credit: "Bernd Dittrich",
    source:
      "https://unsplash.com/photos/an-aerial-view-of-a-black-sand-beach-cI3StaUPYE8",
  },
] as const;
export function DestinationGallery() {
  const [selected, setSelected] = useState<
    (typeof destinations)[number] | null
  >(null);
  return (
    <>
      <div className="destination-gallery">
        {destinations.map((destination, index) => (
          <article
            className={`destination destination-${index}`}
            key={destination.name}
          >
            <button
              className="destination-image"
              onClick={() => setSelected(destination)}
              aria-label={`Discover ${destination.name}`}
            >
              <Image
                src={destination.image}
                alt={destination.alt}
                fill
                style={{ objectPosition: destination.position }}
                sizes={
                  index === 0
                    ? "(max-width: 760px) 100vw, 60vw"
                    : "(max-width: 760px) 100vw, 34vw"
                }
              />
            </button>
            <div className="destination-caption">
              {/* Pulled up so it crosses the photo's bottom edge. */}
              <h3>{destination.name}</h3>
              <div className="destination-meta">
                <span className="section-kicker">
                  <span className="destination-index">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {destination.region}
                </span>
                <button
                  className="link-button"
                  onClick={() => setSelected(destination)}
                  aria-label={`Read about ${destination.name}`}
                >
                  Discover
                </button>
              </div>
              <p>{destination.description}</p>
            </div>
          </article>
        ))}
      </div>
      {selected && (
        <Dialog
          title={selected.name}
          onClose={() => setSelected(null)}
          className="destination-dialog"
        >
          {selected.panorama ? (
            <figure className="destination-dialog-pano">
              <PanoramaViewer
                src={selected.panorama.src}
                poster={selected.image}
                label={`360° view: ${selected.panorama.place}`}
                startYaw={selected.panorama.startYaw}
              />
              <figcaption>
                <span className="section-kicker">
                  360° · {selected.panorama.place}
                </span>
              </figcaption>
            </figure>
          ) : (
            <div className="destination-dialog-photo">
              <Image
                src={selected.image}
                alt={selected.alt}
                fill
                sizes="(max-width: 800px) 92vw, 720px"
              />
            </div>
          )}
          <span className="section-kicker">TRAVEL INSPIRATION</span>
          <h3>{selected.story}</h3>
          <p>{selected.detail}</p>
          <p className="field-hint">
            This is an editorial introduction, not a booking offer. Flight and
            hotel search are not available yet.
          </p>
          <p className="photo-credit">
            <a href={selected.source} target="_blank" rel="noreferrer">
              Photography by {selected.credit} / Unsplash (opens in a new tab)
            </a>
            {selected.panorama && (
              <>
                <br />
                <a
                  href={selected.panorama.source}
                  target="_blank"
                  rel="noreferrer"
                >
                  360° view by {selected.panorama.credit},{" "}
                  {selected.panorama.license}, via Wikimedia Commons (opens in a
                  new tab)
                </a>
              </>
            )}
          </p>
        </Dialog>
      )}
    </>
  );
}
