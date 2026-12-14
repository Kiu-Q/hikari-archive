// Shared by the animation picker and settings. Asset parity is checked in tests.
import { gestures } from './gesture-policy.js';
export const VRMA_FILE_NAMES = [
    ...Object.keys(gestures),
    'hang.vrma', 'idle_loop.vrma', 'idle_pantograph.vrma',
    'idle_sit.vrma',
    'idle_vSign.vrma', 'idle_walk.vrma', 'sit_down.vrma', 'sit_up.vrma',
    'start_1standUp.vrma', 'start_2turnAround.vrma',
    'wave_fast.vrma'
];

export const IDLE_VRMA_FILE_NAMES = VRMA_FILE_NAMES.filter(fileName => fileName.startsWith('idle'));
