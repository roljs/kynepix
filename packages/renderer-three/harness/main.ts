// Test harness page for rendering tests. Exposes hooks on `window.harness`.
import * as THREE from 'three';
import { RENDERER_INFO } from '../src/index';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101820);
const camera = new THREE.PerspectiveCamera(50, canvas.width / canvas.height, 0.1, 100);
camera.position.z = 3;
const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xf2aa4c }));
box.rotation.set(0.5, 0.7, 0);
scene.add(box);
renderer.render(scene, camera);

declare global {
  interface Window {
    harness: { ready: boolean; info: typeof RENDERER_INFO };
  }
}
window.harness = { ready: true, info: RENDERER_INFO };
