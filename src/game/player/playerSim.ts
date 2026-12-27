import type { Collider, KinematicCharacterController, RigidBody, World } from '@dimforge/rapier3d-compat';

type Rapier = Pick<typeof import('@dimforge/rapier3d-compat'), 'Capsule'>;

export const TIME_STEP = 1 / 60;

export const PLAYER = {
  radius: 0.35,
  /** Half the straight part of the capsule. Total height is 2 × (halfHeight + radius). */
  standHalfHeight: 0.55,
  crouchHalfHeight: 0.2,
  walkSpeed: 1.9,
  sprintSpeed: 5.2,
  crouchSpeed: 1.2,
  /** Low enough that a person's weight shows, and high enough that the controls answer at once. */
  acceleration: 10,
  braking: 12,
  gravity: 20,
  maxFallSpeed: 40,
  maxSlope: (50 * Math.PI) / 180,
  stepHeight: 0.3,
} as const;

/** The quickest walk that can be chosen in the settings. Guards hear anything over 3.5 as running. */
export const FASTEST_WALK = 3;

/** Below this the player has left the level and is put back at the start. The tunnel floors are at -8. */
export const KILL_HEIGHT = -20;

export interface PlayerInput {
  /** Wanted direction in world space, length 0 to 1. */
  x: number;
  z: number;
  sprint: boolean;
  crouch: boolean;
  /** Metres per second, when it is not the usual walk. */
  walkSpeed?: number;
}

/**
 * Player movement with no rendering in it. It always advances by TIME_STEP, which is what makes
 * movement the same at every frame rate. The body's origin is at the player's feet.
 */
export class PlayerSim {
  readonly position = { x: 0, y: 0, z: 0 };
  grounded = false;
  crouching = false;
  /** Real horizontal speed after collisions, in metres per second. */
  speed = 0;

  private readonly controller: KinematicCharacterController;
  private readonly wanted = { x: 0, y: 0, z: 0 };
  private readonly headroom;
  private readonly probe = { x: 0, y: 0, z: 0 };
  private vx = 0;
  private vy = 0;
  private vz = 0;

  constructor(
    private readonly rapier: Rapier,
    private readonly world: World,
    private readonly body: RigidBody,
    private readonly collider: Collider,
    private readonly spawn: readonly [number, number, number],
  ) {
    const c = world.createCharacterController(0.02);
    c.setMaxSlopeClimbAngle(PLAYER.maxSlope);
    c.setMinSlopeSlideAngle(PLAYER.maxSlope);
    c.enableAutostep(PLAYER.stepHeight, 0.15, false);
    c.enableSnapToGround(0.3);
    c.setApplyImpulsesToDynamicBodies(true);
    c.setCharacterMass(75);
    this.controller = c;
    // Slightly thinner than the player, so touching a wall does not count as a low ceiling.
    this.headroom = new rapier.Capsule(PLAYER.standHalfHeight, PLAYER.radius - 0.03);
    this.respawn();
  }

  dispose(): void {
    this.world.removeCharacterController(this.controller);
  }

  respawn(): void {
    const [x, y, z] = this.spawn;
    this.teleport(x, y, z);
  }

  teleport(x: number, y: number, z: number): void {
    this.vx = this.vy = this.vz = this.speed = 0;
    this.position.x = x;
    this.position.y = y;
    this.position.z = z;
    this.body.setTranslation(this.position, true);
    this.body.setNextKinematicTranslation(this.position);
  }

  /** Call once before each physics step. */
  step(input: PlayerInput): void {
    const dt = TIME_STEP;
    this.updateCrouch(input.crouch);

    const top = this.crouching ? PLAYER.crouchSpeed : input.sprint ? PLAYER.sprintSpeed : (input.walkSpeed ?? PLAYER.walkSpeed);
    const dx = input.x * top - this.vx;
    const dz = input.z * top - this.vz;
    const gap = Math.hypot(dx, dz);
    if (gap > 0) {
      const rate = input.x === 0 && input.z === 0 ? PLAYER.braking : PLAYER.acceleration;
      const change = Math.min(1, (rate * dt) / gap);
      this.vx += dx * change;
      this.vz += dz * change;
    }
    // Ground snapping holds the player to slopes. A stronger push than this stops slow players climbing stairs.
    this.vy = this.grounded ? -0.1 : Math.max(this.vy - PLAYER.gravity * dt, -PLAYER.maxFallSpeed);

    this.wanted.x = this.vx * dt;
    this.wanted.y = this.vy * dt;
    this.wanted.z = this.vz * dt;
    this.controller.computeColliderMovement(this.collider, this.wanted, undefined, undefined, this.notSelf);
    const moved = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();
    this.speed = Math.hypot(moved.x, moved.z) / dt;

    this.position.x += moved.x;
    this.position.y += moved.y;
    this.position.z += moved.z;
    if (this.position.y < KILL_HEIGHT) this.respawn();
    else this.body.setNextKinematicTranslation(this.position);
  }

  private readonly notSelf = (other: Collider): boolean => other.handle !== this.collider.handle;

  private updateCrouch(wanted: boolean): void {
    if (wanted === this.crouching) return;
    if (!wanted && !this.canStand()) return;
    this.crouching = wanted;
    const half = wanted ? PLAYER.crouchHalfHeight : PLAYER.standHalfHeight;
    this.collider.setHalfHeight(half);
    this.collider.setTranslationWrtParent({ x: 0, y: half + PLAYER.radius, z: 0 });
  }

  private canStand(): boolean {
    this.probe.x = this.position.x;
    this.probe.y = this.position.y + PLAYER.standHalfHeight + PLAYER.radius + 0.03;
    this.probe.z = this.position.z;
    const blocker = this.world.intersectionWithShape(
      this.probe,
      IDENTITY,
      this.headroom,
      undefined,
      undefined,
      this.collider,
      this.body,
    );
    return blocker === null;
  }
}

export const IDENTITY = { x: 0, y: 0, z: 0, w: 1 } as const;
