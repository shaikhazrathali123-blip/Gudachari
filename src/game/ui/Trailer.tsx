'use client';

import { useEffect, useRef, useState } from 'react';
import type { Film } from '@/content/current';

/** A small picture that opens the trailer of a case. The film is only downloaded once it is opened. */
export function Trailer({ film, title }: { film: Film; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="trailer" onClick={() => setOpen(true)}>
        <img src={film.poster} alt="" />
        <span>
          Watch the trailer <small>{film.length}</small>
        </span>
      </button>
      {open && <Player film={film} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}

function Player({ film, title, onClose }: { film: Film; title: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const box = dialog.current!;
    box.showModal();
    // The Back button of the Android app closes the film, and not the app.
    const onBack = (e: Event) => {
      e.preventDefault();
      box.close();
    };
    window.addEventListener('app-back', onBack);
    return () => window.removeEventListener('app-back', onBack);
  }, []);

  const close = () => dialog.current?.close();
  return (
    <dialog ref={dialog} className="film-player" aria-label={`Trailer: ${title}`} onClose={onClose}>
      {failed ? <p>The trailer could not be played. Check your connection and try again.</p> : <video src={film.video} poster={film.poster} controls autoPlay playsInline onEnded={close} onError={() => setFailed(true)} />}
      <button className="plain" autoFocus onClick={close}>
        Close
      </button>
    </dialog>
  );
}
