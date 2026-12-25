import type { ReactNode } from 'react';

export function LoadingScreen() {
  return (
    <div className="overlay solid" role="status">
      <h1>The Ninth Tide</h1>
      <div className="loader" aria-hidden />
      <p>Loading Pier 9</p>
    </div>
  );
}

export function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="overlay solid" role="alert">
      <h1>{title}</h1>
      <p>{children}</p>
    </div>
  );
}
