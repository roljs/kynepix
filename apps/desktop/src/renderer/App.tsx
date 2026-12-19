import { CORE_VERSION } from '@kynepix/core';

export function App() {
  return (
    <main>
      <h1>Kynepix</h1>
      <p data-testid="core-version">Core {CORE_VERSION}</p>
    </main>
  );
}
