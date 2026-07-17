import Phaser from 'phaser';
import { WorldScene } from './scenes/WorldScene';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 640,
  height: 480,
  backgroundColor: '#12131a',
  pixelArt: true,
  physics: { default: 'arcade', arcade: { debug: false } },
  scene: [WorldScene],
});

// Poke at the running game from the browser console: __game.scene.getScene('World')
(window as unknown as { __game: Phaser.Game }).__game = game;
