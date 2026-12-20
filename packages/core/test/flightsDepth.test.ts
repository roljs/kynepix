import { testFlights } from './fixtures/flights';

testFlights((t) => ['kinetic-mosaic', 'assembly-point'].includes(t.id));
