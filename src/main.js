import './styles.css';
import './pwa.js';
import { GameUI } from './ui.js';
import { PoolGame } from './game/PoolGame.js';
import { AudioEngine } from './game/audio.js';
import { OnlineController } from './net/OnlineController.js';

const ui = new GameUI();
const game = new PoolGame(ui);
const audio = new AudioEngine();

game.setAudioEngine(audio);
ui.setSound(true);
const online = new OnlineController(game, ui);

window.__NOIR8__ = { game, ui, online };
