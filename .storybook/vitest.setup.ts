import * as a11yAddonAnnotations from '@storybook/addon-a11y/preview';
import { setProjectAnnotations } from '@storybook/nextjs-vite';
import preview from './preview';

setProjectAnnotations([a11yAddonAnnotations, preview]);
