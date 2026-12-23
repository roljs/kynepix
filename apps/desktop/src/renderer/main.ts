import { startStudio } from '@kynepix/studio';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');
startStudio(container);
