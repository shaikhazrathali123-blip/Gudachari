import { describe } from 'vitest';
import { checkWalking } from './walk';

describe('the player can walk to everything in the test area', () => checkWalking('test-area'));
