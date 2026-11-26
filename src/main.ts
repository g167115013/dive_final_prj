import './style.css';
import { LabGameApp } from './game/LabGameApp';
import { CharacterSandbox } from './sandbox/CharacterSandbox';

type AppMode = 'game' | 'sandbox';

/**
 * Application entry point supporting seamless switching between:
 * - ?mode=game (default in Phase 1): 3D Microbiology Laboratory Whitebox & Movement
 * - ?mode=sandbox: Phase 0 Character & Prop Visual Inspection Sandbox
 */
function bootstrap(): void {
  const canvas = document.getElementById('webgl-canvas') as HTMLCanvasElement | null;
  const overlayContainer = document.getElementById('stage-overlay');
  const panelContainer = document.getElementById('sandbox-panel');

  if (!canvas || !overlayContainer || !panelContainer) {
    throw new Error('Required DOM containers (#webgl-canvas, #stage-overlay, #sandbox-panel) not found.');
  }

  const params = new URLSearchParams(window.location.search);
  const mode: AppMode = params.get('mode') === 'sandbox' ? 'sandbox' : 'game';

  const navigateMode = (nextMode: AppMode): void => {
    const url = new URL(window.location.href);
    url.searchParams.set('mode', nextMode);
    window.location.href = url.toString();
  };

  if (mode === 'sandbox') {
    document.body.classList.remove('mode-game');
    document.body.classList.add('mode-sandbox');
    const sandbox = new CharacterSandbox({
      canvas,
      overlayContainer,
      panelContainer,
      onSwitchToGame: () => navigateMode('game'),
    });
    window.addEventListener('beforeunload', () => sandbox.dispose());
  } else {
    document.body.classList.remove('mode-sandbox');
    document.body.classList.add('mode-game');
    panelContainer.style.display = 'none';
    const app = new LabGameApp(canvas, overlayContainer, () => navigateMode('sandbox'));
    window.addEventListener('beforeunload', () => app.dispose());
  }
}

bootstrap();
