import Image from "next/image";
import { SearchEntry } from "@/components/search-entry";
import { DestinationGallery } from "@/components/destination-gallery";
import { HomeFilmHero } from "@/components/home-film-hero";
import { HomeArrival } from "@/components/home-arrival";
import { DuskSunlight } from "@/components/dusk-sunlight";
import { PhotoCamera } from "@/components/photo-camera";
import Link from "next/link";

export default function HomePage() {
  return (
    <div className="home-page">
      <HomeFilmHero />
      {/* The film descends through the cloud and arrives over an island. */}
      <HomeArrival>
        <div className="container hero-copy">
          <span className="eyebrow">THE ART OF GOING FURTHER</span>
          <h1 id="hero-title">
            Explore the world.
            <br />
            <em>Exceptionally.</em>
          </h1>
          <p>
            Exceptional stays. Seamless journeys.
            <br className="mobile-break" /> Extraordinary destinations.
            <span>Discover a more considered way to travel.</span>
          </p>
          <a className="button button-light" href="#destinations">
            Explore destinations
          </a>
        </div>
        <span className="photo-caption">
          <span>GOLDEN HOUR</span>Sunset on the coast
        </span>
      </HomeArrival>
      {/* Everything below the hero shares one continuous dusk background. */}
      <div className="home-dusk">
        <div className="container search-container" id="booking">
          <SearchEntry flightHref="/flights" hotelHref="/hotels" />
        </div>
        <section
          className="container destination-section"
          id="destinations"
          aria-labelledby="destinations-title"
        >
          <div className="discovery-heading">
            <div>
              <span className="section-kicker">THE INSPIRATION COLLECTION</span>
              <h2 id="destinations-title">
                Somewhere <em>extraordinary</em> awaits.
              </h2>
            </div>
            <p>
              Discover remarkable places, thoughtfully selected for your next
              journey.
            </p>
          </div>
          <DestinationGallery />
          <p className="collection-note">
            A collection of places to inspire you. Photography is not an offer
            of bookable availability.
          </p>
        </section>
        {/* Full-bleed break between the collection and the next section. */}
        <figure className="dusk-break">
          {/* The fade lives on this frame; the photo moves inside it. */}
          <div className="dusk-break-media">
            <Image
              src="/images/patagonia.jpg"
              alt="The granite peaks of Torres del Paine, Patagonia, lit gold at sunrise"
              fill
              sizes="100vw"
            />
          </div>
          <figcaption className="container">
            Some places stay with you long after you leave.
          </figcaption>
        </figure>
        <section
          className="considered-section"
          aria-labelledby="considered-title"
        >
          <div className="container considered-layout">
            <div className="considered-photo">
              <Image
                src="/images/journey.jpg"
                alt="A wide mountain valley and forests inviting a change of perspective"
                fill
                sizes="(max-width: 760px) 100vw, 50vw"
              />
            </div>
            <div className="considered-copy">
              <span className="section-kicker">A LITTLE MORE CONSIDERED</span>
              <h2 id="considered-title">
                Your journey.
                <br />
                <em>Your own way.</em>
              </h2>
              <p>
                The best plans start with a little inspiration. Discover a place
                that speaks to you, then make space for what comes next.
              </p>
              <div className="editorial-detail">
                <h3>A personal place to begin</h3>
                <p>
                  Keep your traveler details, preferred currency and account
                  security together. Ready whenever you are.
                </p>
              </div>
              <Link href="/account" className="text-link">
                Explore your account
              </Link>
            </div>
          </div>
        </section>
        <section className="closing-section">
          <div className="container">
            <span className="section-kicker">WHERE NEXT?</span>
            <h2>
              Your next chapter
              <br />
              starts <em>somewhere.</em>
            </h2>
            <p>Find the journey that feels right for you.</p>
            <a href="#destinations" className="button button-light">
              Find your inspiration
            </a>
          </div>
        </section>
        <DuskSunlight />
        <PhotoCamera />
      </div>
    </div>
  );
}
