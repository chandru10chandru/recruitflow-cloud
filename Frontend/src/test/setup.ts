import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// Mock HTMLCanvasElement.getContext for jsdom LandingPage canvas test
Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
  value: () => ({
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
    }),
    putImageData: vi.fn(),
  }),
});
