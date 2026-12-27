import Link from 'next/link';
import { Poster } from '@/brand/Poster';
import { Weather } from '@/brand/Weather';
import { CURRENT } from '@/content/current';
import { UPCOMING } from '@/content/upcoming';
import './landing.css';

export default function Home() {
  return (
    <main className="landing series" id="top">
      {/* The loading screen comes after Play now, and should not wait for its picture. */}
      <link rel="prefetch" as="image" href="/assets/art/far.webp" />
      <nav className="top" aria-label="Main">
        <a className="name" href="#top">
          Gudachari
        </a>
        <a href="#case">The case</a>
        <a href="#suspects">Suspects</a>
        <a href="#next">Next cases</a>
        <Link className="play" href="/play">
          Play
        </Link>
      </nav>
      <header className="hero">
        {/* From far to near: the road, the detective, the rain, the words. */}
        <div className="frame street">
          <img src="/assets/art/street.webp" alt="" fetchPriority="high" />
        </div>
        <div className="frame walk">
          <img src="/assets/art/walk.webp" alt="A detective in a long coat stands on an empty road at night, with a torch in her hand." fetchPriority="high" />
          <i className="torch" aria-hidden />
        </div>
        <Weather />
        <div className="words">
          <h1 className="film">Gudachari</h1>
          <p>
            They all lie. <strong>Only one killed.</strong>
          </p>
          <div className="ways">
            <Link className="primary" href="/play">
              Play now
            </Link>
            {/* The Android app shows this page too, and does not need to offer itself. */}
            {!process.env.OFFLINE && (
              <a className="download" href="/gudachari.apk" download>
                Download for Android
              </a>
            )}
          </div>
        </div>
      </header>

      <section className="scene" id="case">
        <picture>
          <source media="(orientation: portrait)" srcSet={CURRENT.scene.tall} />
          <img src={CURRENT.scene.wide} alt="" loading="lazy" />
        </picture>
        <div>
          <h2>{CURRENT.title}</h2>
          <p>{CURRENT.teaser}</p>
        </div>
      </section>

      <section className="lineup" id="suspects">
        <h2>{CURRENT.question}</h2>
        <ul>
          {CURRENT.suspects.map((s) => (
            <li key={s.id}>
              <img src={`/assets/art/suspects/${s.id}.webp`} width={720} height={990} alt="" loading="lazy" />
              <h3>{s.name}</h3>
              <p>{s.role}</p>
            </li>
          ))}
        </ul>
        <Link className="primary" href="/play">
          Question them
        </Link>
      </section>

      <section className="next" id="next">
        <h2>Next cases</h2>
        <ul>
          {UPCOMING.map((c) => (
            <li key={c.id}>
              <Poster id={c.id} />
              <div>
                <h3>{c.title}</h3>
                <p>{c.teaser}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <footer>Plays in your browser, on a computer or a phone. Best with headphones.</footer>
    </main>
  );
}
