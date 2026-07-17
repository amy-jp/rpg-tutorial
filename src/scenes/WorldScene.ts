import Phaser from 'phaser';
import { tg, type RunSave } from '../triggair';

const TILE = 32;

// 0 grass, 1 path, 2 water, 3 wall. Indices match the order of the tiles in
// tileset.png, which is all Phaser needs to map data to art.
const WATER = 2, WALL = 3;
const BLOCKING = [WATER, WALL];

const MAP: number[][] = [
  [3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3],
  [3,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,3],
  [3,0,0,0,0,0,0,0,1,1,0,0,0,0,2,2,2,0,0,3],
  [3,0,0,3,3,3,0,0,1,1,0,0,0,2,2,2,2,2,0,3],
  [3,0,0,3,0,0,0,0,1,1,0,0,0,2,2,2,2,2,0,3],
  [3,0,0,3,0,0,0,0,1,1,0,0,0,0,2,2,2,0,0,3],
  [3,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,3],
  [3,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,3],
  [3,0,0,3,0,0,0,0,1,1,0,0,0,0,0,0,0,0,0,3],
  [3,0,0,3,3,3,0,0,1,1,0,0,3,3,3,3,0,0,0,3],
  [3,0,0,0,0,0,0,0,1,1,0,0,3,0,0,3,0,0,0,3],
  [3,0,0,0,0,0,0,0,1,1,0,0,3,0,0,3,0,0,0,3],
  [3,0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0,0,0,3],
  [3,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,3],
  [3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3],
];

const SPAWN = { x: 3 * TILE + TILE / 2, y: 7 * TILE + TILE / 2 };
const SPEED = 140;
const SAVE_DEBOUNCE_MS = 600;

export class WorldScene extends Phaser.Scene {
  private hero!: Phaser.Physics.Arcade.Sprite;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<'up' | 'down' | 'left' | 'right', Phaser.Input.Keyboard.Key>;
  private saveTimer?: number;
  private lastSaved = { x: -1, y: -1 };
  /** Phaser does not await an async create(), so update() runs while the save
   *  is still loading. Without this, an early keypress would save the spawn
   *  point over the position we are about to restore. */
  private ready = false;

  constructor() {
    super('World');
  }

  preload() {
    this.load.spritesheet('tiles', 'assets/tileset.png', { frameWidth: TILE, frameHeight: TILE });
    this.load.image('hero', 'assets/hero.png');
  }

  async create() {
    const map = this.make.tilemap({ data: MAP, tileWidth: TILE, tileHeight: TILE });
    const tileset = map.addTilesetImage('tiles', 'tiles', TILE, TILE)!;
    const layer = map.createLayer(0, tileset, 0, 0) as Phaser.Tilemaps.TilemapLayer;
    layer.setCollision(BLOCKING);

    this.hero = this.physics.add.sprite(SPAWN.x, SPAWN.y, 'hero');
    // The art is 22px wide inside a 32px frame, so the body is inset to match
    // the boots rather than the empty space around the cloak.
    this.hero.body!.setSize(16, 12).setOffset(8, 20);
    this.physics.add.collider(this.hero, layer);
    this.hero.setCollideWorldBounds(true);
    this.physics.world.setBounds(0, 0, MAP[0].length * TILE, MAP.length * TILE);

    this.cursors = this.input.keyboard!.createCursorKeys();
    this.wasd = this.input.keyboard!.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      right: Phaser.Input.Keyboard.KeyCodes.D,
    }) as typeof this.wasd;

    await this.restore();
  }

  /** Anonymous identity + the last saved position, or the spawn point for a new player. */
  private async restore() {
    const status = document.getElementById('status')!;
    try {
      const { playerId } = await tg.login();
      status.textContent = `player ${playerId.slice(0, 10)}… · loading save`;
      const { data } = await tg.saves.get('run');
      const save = data as RunSave;
      this.hero.setPosition(save.x, save.y);
      this.lastSaved = { x: save.x, y: save.y };
      status.textContent = `player ${playerId.slice(0, 10)}… · save restored`;
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'not_found') {
        // First run for this player: no save yet, so the spawn point stands.
        status.textContent = 'new courier · walk around, then reload';
      } else {
        status.textContent = `offline: ${code ?? 'error'} (play continues)`;
        console.error(err);
      }
    } finally {
      this.ready = true;
    }
  }

  private queueSave() {
    if (!this.ready) return;
    window.clearTimeout(this.saveTimer);
    // Read the position when the timer fires, not when it was scheduled. Every
    // frame of movement reschedules this, so a position captured here would be
    // the one from just before the player stopped, not where they actually are.
    this.saveTimer = window.setTimeout(async () => {
      const x = Math.round(this.hero.x);
      const y = Math.round(this.hero.y);
      if (x === this.lastSaved.x && y === this.lastSaved.y) return;
      this.lastSaved = { x, y };
      try {
        await tg.saves.put('run', { x, y } satisfies RunSave);
      } catch (err) {
        // The durable outbox replays this when the connection comes back.
        tg.saves.queue('run', { x, y } satisfies RunSave);
        console.warn('save deferred to outbox', err);
      }
    }, SAVE_DEBOUNCE_MS);
  }

  update() {
    const body = this.hero.body as Phaser.Physics.Arcade.Body;
    const left = this.cursors.left.isDown || this.wasd.left.isDown;
    const right = this.cursors.right.isDown || this.wasd.right.isDown;
    const up = this.cursors.up.isDown || this.wasd.up.isDown;
    const down = this.cursors.down.isDown || this.wasd.down.isDown;

    const vx = (right ? 1 : 0) - (left ? 1 : 0);
    const vy = (down ? 1 : 0) - (up ? 1 : 0);

    body.setVelocity(vx * SPEED, vy * SPEED);
    // Normalise so diagonals are not faster than the axes.
    if (vx !== 0 && vy !== 0) body.velocity.normalize().scale(SPEED);

    if (vx !== 0) this.hero.setFlipX(vx < 0);
    if (vx !== 0 || vy !== 0) this.queueSave();
  }
}
