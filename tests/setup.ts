import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

// Sin globals de Vitest, la limpieza automática de Testing Library no se
// registra sola: se limpia el DOM después de cada prueba.
afterEach(() => {
  cleanup();
});
