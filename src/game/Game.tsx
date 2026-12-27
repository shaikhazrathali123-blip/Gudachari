'use client';

import { Canvas, useThree } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { type CSSProperties, Fragment, Suspense, useEffect, useRef, useState } from 'react';
import { DefaultLoadingManager, PCFShadowMap } from 'three';
import { CASES } from '@/content';
import { CinematicCamera, compileForCamera } from './core/CinematicCamera';
import { AutoResolution, FrameCap, FrameStats } from './core/FrameStats';
import { startEventSounds } from './core/eventSounds';
import { retryFromCheckpoint, trackCheckpoints } from './core/failure';
import { InputManager } from './core/input';
import { goSideways } from './core/screen';
import { session } from './core/session';
import { life } from './ai/life';
import { carDoor, unlockSound } from './core/sound';
import type { Save } from './core/saves';
import { isLive, useGame, useSettings } from './core/store';
import { CaseWorld } from './missions/CaseWorld';
import { enterWorld, leaveCase, openSpot, saveNow, startAutosave, startCase, toTitle, useCase, waitingPanel } from './missions/caseStore';
import { Player } from './player/Player';
import { preloadPerson } from './player/RealPerson';
import { TIME_STEP } from './player/playerSim';
import { BoardPanel } from './ui/BoardPanel';
import { ChoicePanel } from './ui/ChoicePanel';
import { CreditsPanel } from './ui/CreditsPanel';
import { DebugPanel } from './ui/DebugPanel';
import { FaceoffPanel } from './ui/FaceoffPanel';
import { FailedPanel } from './ui/FailedPanel';
import { Hud } from './ui/Hud';
import { InspectPanel } from './ui/InspectPanel';
import { EndingPanel, IntroPanel } from './ui/IntroPanel';
import { LoadingScreen, Message } from './ui/LoadingScreen';
import { loading } from './ui/loadingProgress';
import { MapPanel } from './ui/MapPanel';
import { MatchPanel } from './ui/MatchPanel';
import { NightPanel } from './ui/NightPanel';
import { OpeningPanel } from './ui/OpeningPanel';
import { PauseMenu } from './ui/PauseMenu';
import { PhotoPanel } from './ui/PhotoPanel';
import { StartScreen } from './ui/StartScreen';
import { TalkPanel } from './ui/TalkPanel';
import { TouchControls } from './ui/TouchControls';
import { TurnPhone } from './ui/TurnPhone';
import { WatchPanel } from './ui/WatchPanel';
import { Car } from './vehicles/Car';
import { CityView } from './world/CityView';
import { Lighting } from './world/Lighting';
import { LEVELS } from './world/levels';
import { PierView } from './world/PierView';
import { Soundscape } from './world/Soundscape';
import { TestAreaView } from './world/TestAreaView';

DefaultLoadingManager.onProgress = (_, done, total) => {
  loading.value = Math.max(loading.value, done / Math.max(total, 1));
};

function hasWebGL2(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}

function frameCap(): number | null {
  const value = Number(new URLSearchParams(window.location.search).get('fps'));
  return value >= 10 && value <= 240 ? value : null;
}

/** Gets in or out of the car. */
function toggleCar() {
  const { driving, target, set } = useGame.getState();
  const { player } = session;
  const car = driving ? session.car : session.vehicles.get(target?.id ?? '');
  if (!car || !player) return;
  if (!driving) {
    session.car = car;
    carDoor(true);
    set({ driving: true, target: null });
    useCase.getState().dispatch({ type: 'depart' });
    return;
  }
  const place = car.exit();
  if (!place) return;
  carDoor(false);
  set({ driving: false, target: null });
  player.stand(place, car.yaw);
}

/** Mounts only once everything inside the Suspense boundary has loaded. */
function Ready() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    // Prepares every shader now, so nothing stutters the first time it comes into view.
    compileForCamera(gl, scene, camera);
    enterWorld();
    // The title screen is up, so fetch the people of the missions while the player reads it.
    for (const { characters } of Object.values(CASES)) for (const c of Object.values(characters)) if (c.model) preloadPerson(c.model);
    return () => useGame.getState().set({ phase: 'loading' });
  }, [gl, scene, camera]);
  return null;
}

export default function Game() {
  const surface = useRef<HTMLDivElement>(null);
  const phase = useGame((s) => s.phase);
  const panel = useGame((s) => s.panel);
  const touch = useGame((s) => s.touch);
  const dpr = useGame((s) => s.dpr);
  const lightGraphics = useSettings((s) => s.lightGraphics);
  const buttonSize = useSettings((s) => s.buttonSize);
  const inspecting = useGame((s) => s.inspecting);
  const content = useCase((s) => s.content);
  const level = LEVELS[useGame((s) => s.level)];
  const live = phase === 'playing' && panel === null;
  const [supported] = useState(hasWebGL2);
  const [cap] = useState(frameCap);
  const pausedAt = useRef(0);

  const pause = () => {
    if (!isLive()) return;
    pausedAt.current = performance.now();
    useGame.getState().set({ phase: 'paused' });
    if (document.pointerLockElement) document.exitPointerLock();
  };

  const captureMouse = async () => {
    if (useGame.getState().touch) return;
    try {
      await surface.current?.requestPointerLock();
    } catch {
      // Browsers refuse for about a second after Escape. The player can click again, or drag to look.
    }
  };

  const play = () => {
    useGame.getState().set({ phase: 'playing' });
    if (isLive()) void captureMouse();
  };

  const start = (mission: string, save: Save | null) => {
    unlockSound();
    if (useGame.getState().touch) void goSideways();
    if (startCase(mission, save)) void captureMouse();
  };

  /** Goes back to the world. A question left half-way can be picked up again later. */
  const closePanel = () => {
    const { panel: open } = useGame.getState();
    if (open === null || open === 'ending' || open === 'failed') return;
    if (open === 'opening') return useGame.getState().set({ panel: 'intro' });
    if (open === 'choice' && waitingPanel()) return;
    if (open === 'credits' && waitingPanel()) return;
    // Set first, so ending the conversation does not close the screen a second time.
    useGame.getState().set({ panel: null, inspecting: null });
    if (useCase.getState().state.talk) useCase.getState().dispatch({ type: 'leave' });
    const next = waitingPanel();
    if (next) return useGame.getState().set({ panel: next, target: null });
    void captureMouse();
  };

  const retry = () => {
    retryFromCheckpoint();
    void captureMouse();
  };

  const openMap = () => {
    if (useGame.getState().level === 'city') useGame.getState().set({ panel: 'map', target: null });
  };

  const interact = () => {
    const { target } = useGame.getState();
    if (!target) return;
    const { dispatch } = useCase.getState();
    if (target.kind === 'car') toggleCar();
    else if (target.kind === 'spot') openSpot(useCase.getState().content!.mission.spots.find((s) => s.id === target.id)!);
    else if (target.kind === 'clue' && useCase.getState().content!.clues[target.id]!.photograph) {
      useGame.getState().set({ panel: 'photo', inspecting: target.id, target: null });
    } else if (target.kind === 'clue') {
      dispatch({ type: 'collect', clue: target.id });
      useGame.getState().set({ panel: 'inspect', inspecting: target.id, target: null });
    } else if (useCase.getState().state.faceoff?.person === target.id) {
      useGame.getState().set({ panel: 'faceoff', target: null });
    } else {
      dispatch({ type: 'talk', person: target.id });
      if (useCase.getState().state.talk) useGame.getState().set({ panel: 'talk', target: null });
    }
  };

  /** Leaves the open screen, or pauses, or goes on playing. */
  const back = () => {
    const { phase: now } = useGame.getState();
    if (now === 'playing' && !isLive()) closePanel();
    else if (now === 'playing') pause();
    // One press of Escape can both release the mouse and arrive as a key. Do not undo the pause.
    else if (now === 'paused' && performance.now() - pausedAt.current > 300) play();
  };

  const [input] = useState(
    () =>
      new InputManager({
        onAuto: (auto) => useGame.getState().set({ auto }),
        bindings: () => useSettings.getState().bindings,
        active: isLive,
        driving: () => useGame.getState().driving,
        onAction: (action) => {
          const { debug } = useGame.getState();
          if (action === 'debug') return useGame.getState().set({ debug: !debug });
          if (action === 'interact') return interact();
          if (action === 'board') return useGame.getState().set({ panel: 'board', target: null });
          if (action === 'map') return openMap();
          if (action === 'shove' || action === 'arrest' || action === 'fire') return life.act?.(action);
          back();
        },
      }),
  );

  useEffect(() => {
    if (!supported) return;
    const detach = input.attach(surface.current!);
    const onLock = () => {
      if (!document.pointerLockElement) pause();
    };
    const onHide = () => {
      if (!document.hidden) return;
      pause();
      void saveNow();
    };
    // The Android app sends this for the phone's Back button, and closes when nobody here has used it.
    const onBack = (e: Event) => {
      const { phase: now } = useGame.getState();
      if (now !== 'playing' && now !== 'paused') return;
      e.preventDefault();
      back();
    };
    const onTouch = (e: PointerEvent) => {
      unlockSound();
      if (e.pointerType === 'touch' && !useGame.getState().touch) useGame.getState().set({ touch: true });
    };
    const onKey = (e: KeyboardEvent) => {
      unlockSound();
      const known = Object.values(useSettings.getState().bindings).includes(e.code);
      if (known && useGame.getState().touch) useGame.getState().set({ touch: false });
    };
    window.addEventListener('app-back', onBack);
    window.addEventListener('pointerdown', onTouch, { capture: true });
    window.addEventListener('keydown', onKey, { capture: true });
    const stopAutosave = startAutosave();
    const stopCheckpoints = trackCheckpoints();
    const stopSounds = startEventSounds();
    const stopGame = useGame.subscribe((now, before) => {
      if (now.panel === before.panel && now.phase === before.phase) return;
      // Keys held when a screen opens must not still be held when it closes.
      input.clear();
      if (now.panel !== null && document.pointerLockElement) document.exitPointerLock();
    });
    const stopCase = useCase.subscribe((now, before) => {
      const { panel: open } = useGame.getState();
      if (now.round !== before.round) return;
      if (open === 'ending' && !now.state.outcome) useGame.getState().set({ panel: waitingPanel() });
      else if (now.state.outcome && !before.state.outcome) useGame.getState().set({ panel: 'ending' });
      else if (now.state.credits && !before.state.credits) useGame.getState().set({ panel: 'credits' });
      else if (open === 'talk' && !now.state.talk) closePanel();
      else if (open === 'choice' && !waitingPanel()) closePanel();
      else if (open === 'credits' && !waitingPanel()) closePanel();
      // Naming the killer is not the end. Now Rhea has to walk up to her.
      else if (open === 'board' && now.state.faceoff && !before.state.faceoff) closePanel();
      else if (open === null && now.state !== before.state && waitingPanel()) useGame.getState().set({ panel: waitingPanel(), target: null });
    });
    document.addEventListener('pointerlockchange', onLock);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      detach();
      stopAutosave();
      stopCheckpoints();
      stopSounds();
      stopGame();
      stopCase();
      leaveCase();
      window.removeEventListener('app-back', onBack);
      window.removeEventListener('pointerdown', onTouch, { capture: true });
      window.removeEventListener('keydown', onKey, { capture: true });
      document.removeEventListener('pointerlockchange', onLock);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [input, supported]);

  if (!supported) {
    return (
      <Message title="This browser cannot run the game">
        The game needs WebGL 2. Update your browser, or turn on hardware acceleration in its settings.
      </Message>
    );
  }

  return (
    <main className={touch ? 'game touch' : 'game'} style={{ '--size': buttonSize } as CSSProperties}>
      <div
        ref={surface}
        className="surface"
        onClick={() => {
          if (live && !document.pointerLockElement) void captureMouse();
        }}
      >
        <Canvas
          shadows={{ type: PCFShadowMap }}
          dpr={dpr}
          camera={{ fov: 60, near: 0.08, far: 150 }}
          frameloop={cap ? 'never' : 'always'}
          gl={{ powerPreference: 'high-performance' }}
        >
          <Fragment key={level.id}>
            {level.id === 'test-area' && <Lighting />}
            <Suspense fallback={null}>
              <Physics timeStep={TIME_STEP} updatePriority={-1} paused={!live && phase !== 'ready'}>
                {level.vehicles.map((v) => (
                  <Car key={v.id} input={input} place={v} />
                ))}
                <Player input={input} level={level} />
                {/* After the player, so reflections use this frame's camera. */}
                {level.id === 'pier-9' ? <PierView /> : level.id === 'city' ? <CityView /> : <TestAreaView />}
                <CaseWorld />
              </Physics>
              <Soundscape level={level} input={input} />
              <Ready />
            </Suspense>
          </Fragment>
          <FrameStats />
          <CinematicCamera />
          {/* Full graphics never go below one pixel per screen pixel, because the picture turns blurry. */}
          {!cap && <AutoResolution min={lightGraphics ? 0.55 : 1} max={lightGraphics ? 1.25 : 1.5} />}
          {cap && <FrameCap fps={cap} />}
        </Canvas>
      </div>

      <DebugPanel />
      {phase === 'loading' && <LoadingScreen last />}
      {phase === 'ready' && <StartScreen onStart={start} />}
      {live && touch && (
        <TouchControls
          input={input}
          onInteract={interact}
          onBoard={() => useGame.getState().set({ panel: 'board', target: null })}
          onMap={openMap}
          onPause={pause}
        />
      )}
      {live && <Hud />}
      {phase === 'playing' && panel === 'opening' && <OpeningPanel onClose={closePanel} />}
      {phase === 'playing' && panel === 'choice' && <ChoicePanel />}
      {phase === 'playing' && panel === 'credits' && <CreditsPanel />}
      {phase === 'playing' && panel === 'faceoff' && <FaceoffPanel onClose={closePanel} />}
      {phase === 'playing' && panel === 'intro' && <IntroPanel onClose={closePanel} />}
      {phase === 'playing' && panel === 'inspect' && inspecting && content && (
        <InspectPanel key={inspecting} clue={content.clues[inspecting]!} onClose={closePanel} />
      )}
      {phase === 'playing' && panel === 'photo' && inspecting && content && <PhotoPanel clue={content.clues[inspecting]!} onClose={closePanel} />}
      {phase === 'playing' && panel === 'match' && <MatchPanel onClose={closePanel} />}
      {phase === 'playing' && panel === 'watch' && inspecting && content && <WatchPanel clue={content.clues[inspecting]!} onClose={closePanel} />}
      {phase === 'playing' && panel === 'night' && <NightPanel onClose={closePanel} />}
      {phase === 'playing' && panel === 'talk' && <TalkPanel onClose={closePanel} />}
      {phase === 'playing' && panel === 'board' && (
        <BoardPanel
          onClose={closePanel}
          onInspect={(clue) => useGame.getState().set({ panel: 'inspect', inspecting: clue })}
        />
      )}
      {phase === 'playing' && panel === 'map' && <MapPanel onClose={closePanel} />}
      {phase === 'playing' && panel === 'failed' && <FailedPanel onRetry={retry} />}
      {phase === 'playing' && panel === 'ending' && content && (
        <EndingPanel onLeave={toTitle} onRestart={() => start(content.mission.id, null)} />
      )}
      {phase === 'paused' && <PauseMenu onResume={play} />}
      {touch && phase !== 'loading' && <TurnPhone />}
    </main>
  );
}
