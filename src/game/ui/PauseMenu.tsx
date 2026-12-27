'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ACTION_LABELS, type Action, REBINDABLE, keyLabel } from '../core/bindings';
import { returnToStart } from '../core/session';
import { useGame, useSettings } from '../core/store';
import { FASTEST_WALK, PLAYER } from '../player/playerSim';
import { LanguageSetting } from './LanguageSetting';
import { DRIVE_HELP, TOUCH_HELP } from './IntroPanel';
import { usePadNavigation } from './usePadNavigation';

export function PauseMenu({ onResume }: { onResume: () => void }) {
  const settings = useSettings();
  const { touch, debug } = useGame();
  usePadNavigation();
  const [waiting, setWaiting] = useState<Action | null>(null);

  // While waiting for a new key, take the next key press before the game sees it.
  useEffect(() => {
    if (!waiting) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code && e.code !== 'Escape') useSettings.getState().bind(waiting, e.code);
      setWaiting(null);
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [waiting]);

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Paused">
      <div className="menu">
        <h2>Paused</h2>
        <div className="row">
          <button className="primary" autoFocus onClick={onResume}>
            Resume
          </button>
          <button
            onClick={() => {
              returnToStart(useGame.getState().driving);
              onResume();
            }}
          >
            Back to start point
          </button>
          <Link href="/">Quit to title</Link>
        </div>

        <h3>Language</h3>
        <LanguageSetting />

        <h3>Camera and Focus</h3>
        <label className="field">
          <span>Look speed</span>
          <input
            type="range"
            min={0.2}
            max={3}
            step={0.1}
            value={settings.sensitivity}
            onChange={(e) => settings.setSensitivity(Number(e.target.value))}
          />
          <output>{settings.sensitivity.toFixed(1)}</output>
        </label>
        <label className="field">
          <span>Invert up and down</span>
          <input type="checkbox" checked={settings.invertY} onChange={(e) => settings.setInvertY(e.target.checked)} />
        </label>

        <label className="field">
          <span>Brighter Focus markers, seen through walls</span>
          <input type="checkbox" checked={settings.brightFocus} onChange={(e) => settings.setBrightFocus(e.target.checked)} />
        </label>

        <h3>Walking</h3>
        <label className="field">
          <span>Walking speed</span>
          <input
            type="range"
            min={PLAYER.walkSpeed}
            max={FASTEST_WALK}
            step={0.1}
            value={settings.walkSpeed}
            onChange={(e) => settings.setWalkSpeed(Number(e.target.value))}
          />
          <output>{settings.walkSpeed.toFixed(1)}</output>
        </label>

        <h3>Sound</h3>
        <label className="field">
          <span>Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.volume}
            onChange={(e) => settings.setVolume(Number(e.target.value))}
          />
          <output>{Math.round(settings.volume * 100)}</output>
        </label>
        <label className="field">
          <span>Rain</span>
          <input type="range" min={0} max={1} step={0.05} value={settings.rain} onChange={(e) => settings.setRain(Number(e.target.value))} />
          <output>{Math.round(settings.rain * 100)}</output>
        </label>

        <h3>Graphics</h3>
        <label className="field">
          <span>Lighter graphics, for a smoother game</span>
          <input
            type="checkbox"
            checked={settings.lightGraphics}
            onChange={(e) => settings.setLightGraphics(e.target.checked)}
          />
        </label>
        <label className="field">
          <span>Show frame rate</span>
          <input type="checkbox" checked={debug} onChange={(e) => useGame.getState().set({ debug: e.target.checked })} />
        </label>

        {touch ? (
          <>
            <h3>Touch controls</h3>
            <label className="field">
              <span>Button size</span>
              <input
                type="range"
                min={0.8}
                max={1.2}
                step={0.05}
                value={settings.buttonSize}
                onChange={(e) => settings.setButtonSize(Number(e.target.value))}
              />
              <output>{Math.round(settings.buttonSize * 100)}</output>
            </label>
            {/* iPhones do not let web pages vibrate. */}
            {'vibrate' in navigator && (
              <label className="field">
                <span>Vibrate when a button is pressed</span>
                <input type="checkbox" checked={settings.vibration} onChange={(e) => settings.setVibration(e.target.checked)} />
              </label>
            )}
            <p className="note">{TOUCH_HELP}</p>
            <p className="note">{DRIVE_HELP}</p>
          </>
        ) : (
          <>
            <h3>Keys</h3>
            <div className="keys">
              {REBINDABLE.map((action) => (
                <div key={action} className="field">
                  <span>{ACTION_LABELS[action]}</span>
                  <button onClick={() => setWaiting(action)} aria-label={`Change key for ${ACTION_LABELS[action]}`}>
                    {waiting === action ? 'Press a key' : keyLabel(settings.bindings[action])}
                  </button>
                </div>
              ))}
            </div>
            <p className="note">
              Gamepad: left stick moves, right stick looks, A sprints, X interacts, left bumper is Focus, View opens the
              board, D-pad up opens the city map, press the left stick for auto walk and
              the right stick to crouch, Start pauses.
              On foot in the city: B shoves, Y arrests, right trigger fires.
              Driving: right trigger accelerates, left trigger brakes, B is the handbrake. In menus, A selects.
            </p>
          </>
        )}
        <button onClick={settings.reset}>Reset settings</button>
      </div>
    </div>
  );
}
