import { useState } from 'react';
import { createProject, type Project } from '@kynepix/core';
import { bridge, messageOf, randomSeed } from './lib/bridge';
import { Editor } from './screens/Editor';
import { ProjectsScreen } from './screens/ProjectsScreen';

export function App() {
  const [open, setOpen] = useState<Project | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openProject = async (id: string) => {
    try {
      setOpen(await bridge.projects.load(id));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const newProject = async () => {
    const now = Date.now();
    const name = `My video ${new Date(now).toLocaleDateString(undefined, { dateStyle: 'medium' })}`;
    try {
      const p = createProject({ id: crypto.randomUUID(), name, now, seed: randomSeed(), appVersion: await bridge.appVersion() });
      await bridge.projects.save(p);
      setOpen(p);
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  };

  if (open) return <Editor key={open.id} initial={open} onClose={() => setOpen(null)} onNew={() => void newProject()} />;
  return <ProjectsScreen error={error} onOpen={(id) => void openProject(id)} onCreate={() => void newProject()} />;
}
