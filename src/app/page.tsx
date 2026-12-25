import Link from 'next/link';

export default function Home() {
  return (
    <main className="overlay solid">
      <p className="eyebrow">Port Verity, 05:40</p>
      <h1>The Ninth Tide</h1>
      <p>Eight drownings were called accidents. The ninth was a reporter.</p>
      <Link className="primary" href="/play">
        Play
      </Link>
    </main>
  );
}
