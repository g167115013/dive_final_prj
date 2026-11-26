import * as THREE from 'three';
import type { EventBus, GameEvents } from './EventBus';

export type EngineUpdateCallback = (dt: number, elapsed: number) => void;

/**
 * Core Three.js Engine managing WebGLRenderer, Scene, Camera, Lighting,
 * ResizeObserver, and the requestAnimationFrame loop.
 * Uses a clean Nintendo miniature diorama telephoto FOV (34°) for cute, readable proportions.
 * Strictly zero DOM manipulation inside the render loop (AGENTS.md §3.1).
 */
export class Engine {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;

  private readonly canvas: HTMLCanvasElement;
  private readonly eventBus: EventBus<GameEvents>;
  private readonly clock = new THREE.Clock();
  private readonly updateCallbacks = new Set<EngineUpdateCallback>();
  private readonly resizeObserver: ResizeObserver;

  private rafId = 0;
  private elapsed = 0;
  private frameCounter = 0;
  private metricsElapsed = 0;
  private isRunning = false;

  constructor(canvas: HTMLCanvasElement, eventBus: EventBus<GameEvents>) {
    this.canvas = canvas;
    this.eventBus = eventBus;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene.background = new THREE.Color('#cde6f7');

    // Telephoto diorama FOV (34°) gives cute Nintendo miniature toy-world proportions
    const { width, height } = this.getViewportSize();
    this.camera = new THREE.PerspectiveCamera(34, width / Math.max(height, 1), 0.1, 80);

    this.setupLighting();
    this.handleResize();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    if (canvas.parentElement) {
      this.resizeObserver.observe(canvas.parentElement);
    }
  }

  public setBackdropColor(hex: string): void {
    this.scene.background = new THREE.Color(hex);
  }

  public onUpdate(cb: EngineUpdateCallback): () => void {
    this.updateCallbacks.add(cb);
    return () => this.updateCallbacks.delete(cb);
  }

  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.clock.start();
    this.loop();
  }

  public stop(): void {
    this.isRunning = false;
    cancelAnimationFrame(this.rafId);
  }

  public dispose(): void {
    this.stop();
    this.resizeObserver.disconnect();
    this.updateCallbacks.clear();
    this.renderer.dispose();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#ffffff', '#b3c4d4', 1.3);
    hemi.position.set(0, 12, 0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff8eb', 1.35);
    sun.position.set(9, 16, 11);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 42;
    const extent = 14;
    sun.shadow.camera.left = -extent;
    sun.shadow.camera.right = extent;
    sun.shadow.camera.top = extent;
    sun.shadow.camera.bottom = -extent;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight('#d4ecff', 0.45);
    fill.position.set(-9, 10, -10);
    this.scene.add(fill);
  }

  private loop = (): void => {
    if (!this.isRunning) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    for (const cb of this.updateCallbacks) {
      cb(dt, this.elapsed);
    }

    this.renderer.render(this.scene, this.camera);

    this.frameCounter++;
    this.metricsElapsed += dt;
    if (this.metricsElapsed >= 0.5) {
      const fps = Math.round(this.frameCounter / this.metricsElapsed);
      this.frameCounter = 0;
      this.metricsElapsed = 0;
      this.eventBus.emit('metrics:updated', {
        fps,
        triangles: this.renderer.info.render.triangles,
        drawCalls: this.renderer.info.render.calls,
      });
    }
  };

  private getViewportSize(): { width: number; height: number } {
    const parent = this.canvas.parentElement;
    return {
      width: parent?.clientWidth || window.innerWidth,
      height: parent?.clientHeight || window.innerHeight,
    };
  }

  private handleResize(): void {
    const { width, height } = this.getViewportSize();
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }
}
