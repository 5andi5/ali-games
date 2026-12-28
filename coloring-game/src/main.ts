import './style.css';
import * as THREE from 'three';
import type { Cat } from './game/cat';
import { CATS } from './game/cats';
import { CONFIG } from './game/config';
import { Orbit } from './game/orbit';
import { Painter, type Tool } from './game/painter';
import { toRGB } from './game/part';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const canvas = $<HTMLCanvasElement>('#game');
const picker = $('#picker');
const studio = $('#studio');

// --- Scene ----------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, 0.1, 100);
// Bright and even, so paint looks like the chosen crayon.
scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b4e0, 2.3));
const sun = new THREE.DirectionalLight(0xffffff, 1.35);
camera.add(sun);
sun.position.set(-2, 3, 2);
scene.add(camera, sun.target, createShadow());

/** Soft blob that grounds the cat. */
function createShadow(): THREE.Mesh {
  const size = 128;
  const blob = document.createElement('canvas');
  blob.width = blob.height = size;
  const context = blob.getContext('2d')!;
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(43,37,69,0.42)');
  gradient.addColorStop(0.55, 'rgba(43,37,69,0.22)');
  gradient.addColorStop(1, 'rgba(43,37,69,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blob), transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6.4).rotateX(-Math.PI / 2), material);
  mesh.position.y = -0.03;
  return mesh;
}

// --- Studio ---------------------------------------------------------------
const orbit = new Orbit(camera);
const painter = new Painter(canvas, orbit, updateUndo);
const undoButton = $<HTMLButtonElement>('#undo');
const crayons = $('#crayons');
const sizes = $('#sizes');
const top = $('.top');
const tray = $('#tray');

function updateUndo(): void {
  undoButton.disabled = !painter.cat?.canUndo;
}

function press(group: HTMLElement, active: number): void {
  [...group.children].forEach((button, i) => button.setAttribute('aria-pressed', String(i === active)));
}

function setTool(tool: Tool): void {
  painter.tool = tool;
  $('#tool-fill').setAttribute('aria-pressed', String(tool === 'fill'));
  $('#tool-brush').setAttribute('aria-pressed', String(tool === 'brush'));
  sizes.classList.toggle('off', tool !== 'brush');
  $('#hint').textContent =
    tool === 'fill' ? 'Pieskaries laukumam, lai to izkrāsotu. Velc, lai pagrieztu.' : 'Zīmē uz kaķa. Velc tam blakus, lai pagrieztu.';
}

CONFIG.colors.forEach(({ name, hex }, i) => {
  const crayon = document.createElement('button');
  crayon.type = 'button';
  crayon.className = 'crayon';
  crayon.setAttribute('aria-label', name);
  crayon.title = name;
  crayon.style.setProperty('--color', `#${hex.toString(16).padStart(6, '0')}`);
  crayon.addEventListener('click', () => {
    painter.color = toRGB(hex);
    press(crayons, i);
  });
  crayons.append(crayon);
});
CONFIG.brushes.forEach(({ label, radius }, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'size';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.style.setProperty('--dot', `${8 + i * 7}px`);
  button.addEventListener('click', () => {
    painter.brushRadius = radius;
    press(sizes, i);
    setTool('brush');
  });
  sizes.append(button);
});
painter.color = toRGB(CONFIG.colors[CONFIG.defaultColor].hex);
press(crayons, CONFIG.defaultColor);
press(sizes, CONFIG.defaultBrush);
setTool('fill');

$('#tool-fill').addEventListener('click', () => setTool('fill'));
$('#tool-brush').addEventListener('click', () => setTool('brush'));
$('#turn-left').addEventListener('click', () => (orbit.yaw -= CONFIG.camera.turnStep));
$('#turn-right').addEventListener('click', () => (orbit.yaw += CONFIG.camera.turnStep));
undoButton.addEventListener('click', undo);
$('#clear').addEventListener('click', () => {
  painter.cat?.clear();
  updateUndo();
});
$('#change').addEventListener('click', showPicker);

function undo(): void {
  painter.cat?.undo();
  updateUndo();
}

window.addEventListener('keydown', (e) => {
  if (!painter.cat) return;
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
    e.preventDefault();
    undo();
  }
  if (e.code === 'ArrowLeft') orbit.yaw -= CONFIG.camera.turnStep / 2;
  if (e.code === 'ArrowRight') orbit.yaw += CONFIG.camera.turnStep / 2;
});

// --- Picker ---------------------------------------------------------------
const cats: Cat[] = [];
const portraits: HTMLCanvasElement[] = [];
const cards = CATS.map((design, i) => {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'card';
  card.disabled = true;
  const portrait = document.createElement('canvas');
  portrait.width = portrait.height = 400;
  const name = document.createElement('span');
  name.textContent = design.name;
  card.append(portrait, name);
  card.addEventListener('click', () => openStudio(i));
  $('#cards').append(card);
  portraits.push(portrait);
  return card;
});

/** Draws a cat's current state onto its card, so finished work shows up in the picker. */
function drawPortrait(index: number): void {
  const cat = cats[index];
  const target = portraits[index];
  const { center, size } = cat.portrait;
  const lens = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
  const distance = size / Math.tan(THREE.MathUtils.degToRad(12));
  const yaw = Math.sign(CATS[index].yaw) * 0.32;
  lens.position.set(center.x + Math.sin(yaw) * distance, center.y + distance * 0.06, center.z + Math.cos(yaw) * distance);
  lens.lookAt(center);
  lens.add(sun); // light follows whichever camera is in use
  scene.add(cat.group, lens);
  renderer.setPixelRatio(1);
  renderer.setSize(target.width, target.height, false);
  renderer.render(scene, lens);
  const context = target.getContext('2d')!;
  context.clearRect(0, 0, target.width, target.height);
  context.drawImage(canvas, 0, 0);
  scene.remove(cat.group, lens);
  camera.add(sun);
  resize();
}

function openStudio(index: number): void {
  const cat = cats[index];
  painter.cat = cat;
  scene.add(cat.group);
  orbit.focus(cat.bounds, CATS[index].yaw);
  $('#cat-name').textContent = CATS[index].name;
  picker.hidden = true;
  studio.hidden = false;
  updateUndo();
}

function showPicker(): void {
  const index = cats.indexOf(painter.cat!);
  scene.remove(cats[index].group);
  painter.cat = null;
  studio.hidden = true;
  picker.hidden = false;
  drawPortrait(index);
  cards[index].focus();
}

// --- Loop -----------------------------------------------------------------
function resize(): void {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const timer = new THREE.Timer();
timer.connect(document);
renderer.setAnimationLoop((time) => {
  timer.update(time);
  // Build one cat per frame, so the page appears at once and cards fill in.
  if (cats.length < CATS.length) {
    cats.push(CATS[cats.length].build());
    drawPortrait(cats.length - 1);
    cards[cats.length - 1].disabled = false;
  }
  if (!painter.cat) return;
  const dt = THREE.MathUtils.clamp(timer.getDelta(), 0, 1 / 20);
  orbit.update(dt, window.innerWidth, window.innerHeight, top.offsetHeight, tray.offsetHeight);
  renderer.render(scene, camera);
});

if (import.meta.env.DEV) {
  Object.assign(window, { THREE, scene, camera, orbit, painter, cats });
}
