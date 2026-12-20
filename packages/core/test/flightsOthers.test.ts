import { testFlights } from './fixtures/flights';

testFlights((t) => !['collage-plane', 'kinetic-mosaic', 'assembly-point'].includes(t.id));
