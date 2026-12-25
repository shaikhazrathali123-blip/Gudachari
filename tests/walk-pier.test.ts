import { describe } from 'vitest';
import { checkWalking } from './walk';

// The yard, the pier and the first stretch of road. The car tests cover the rest of the road.
describe('the player can walk to everything at Pier 9', () => checkWalking('pier-9', 44));
