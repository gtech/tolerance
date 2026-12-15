import * as esbuild from 'esbuild';
import { copyFileSync, mkdirSync, existsSync, readdirSync } from 'fs';
import { dirname, join } from 'path';

const isWatch = process.argv.includes('--watch');
const isFirefox = process.argv.includes('--firefox');

const commonOptions = {
  bundle: true,
  minify: !isWatch,
  sourcemap: isWatch,
  target: isFirefox ? 'firefox109' : 'chrome120',
  format: 'esm',
};

// Ensure dist directories exist
const dirs = ['dist', 'dist/popup', 'dist/dashboard', 'dist/assets', 'dist/icons'];
dirs.forEach(dir => {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
});

// Copy static files
const manifestFile = isFirefox ? 'manifest.firefox.json' : 'manifest.json';
const staticFiles = [
  [manifestFile, 'dist/manifest.json'],
  ['src/popup/popup.html', 'dist/popup/popup.html'],
  ['src/dashboard/index.html', 'dist/dashboard/index.html'],
  ['src/welcome/welcome.html', 'dist/welcome/welcome.html'],
  ['src/content/reddit-gate.css', 'dist/reddit-gate.css'],
  ['src/content/instagram/gate.css', 'dist/instagram-gate.css'],
  ['src/content/instagram/reels-button.css', 'dist/instagram-reels-button.css'],
  ['src/content/twitch/hide-recaps.css', 'dist/twitch-hide-recaps.css'],
];

function copyStatic() {
  staticFiles.forEach(([src, dest]) => {
    if (existsSync(src)) {
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(src, dest);
    }
  });

  // Copy icons folder
  const iconsDir = 'icons';
  if (existsSync(iconsDir)) {
    const iconFiles = readdirSync(iconsDir);
    iconFiles.forEach(file => {
      if (file.endsWith('.png')) {
        copyFileSync(join(iconsDir, file), join('dist/icons', file));
      }
    });
  }
}

// Build configs for each entry point
const builds = [
  {
    ...commonOptions,
    entryPoints: ['src/content/index.ts'],
    outfile: 'dist/content.js',
    format: 'iife', // Content scripts need IIFE
  },
  {
    ...commonOptions,
    entryPoints: ['src/content/twitter/index.ts'],
    outfile: 'dist/twitter.js',
    format: 'iife', // Content scripts need IIFE (Twitter/X feed processing)
  },
  {
    ...commonOptions,
    entryPoints: ['src/content/twitter/early.ts'],
    outfile: 'dist/twitter-early.js',
    format: 'iife', // Content scripts need IIFE (document_start blur before twitter.js loads)
  },
  {
    ...commonOptions,
    entryPoints: ['src/content/youtube/early.ts'],
    outfile: 'dist/youtube-early.js',
    format: 'iife', // Content scripts need IIFE (document_start blur before youtube.js loads)
  },
  {
    ...commonOptions,
    entryPoints: ['src/content/facebook/early.ts'],
    outfile: 'dist/facebook-early.js',
    format: 'iife', // Content scripts need IIFE (document_start blur before facebook.js loads)
  },
  {
    ...commonOptions,
    entryPoints: ['src/content/tracker.ts'],
    outfile: 'dist/tracker.js',
    format: 'iife', // Content scripts need IIFE (lightweight heartbeat for other social media sites)
  },
  {
    ...commonOptions,
    entryPoints: ['src/content/youtube/index.ts'],
    outfile: 'dist/youtube.js',
    format: 'iife', // Content scripts need IIFE (YouTube feed processing)
  },
  {
    ...commonOptions,
    entryPoints: ['src/content/instagram/index.ts'],
    outfile: 'dist/instagram.js',
    format: 'iife', // Content scripts need IIFE (Instagram feed processing)
  },
  {
    ...commonOptions,
    entryPoints: ['src/content/facebook/index.ts'],
    outfile: 'dist/facebook.js',
    format: 'iife', // Content scripts need IIFE (Facebook feed processing)
  },
  {
    ...commonOptions,
    entryPoints: ['src/content/linkedin/early.ts'],
    outfile: 'dist/linkedin-early.js',
    format: 'iife', // Content scripts need IIFE (document_start blur before linkedin.js loads)
  },
  {
    ...commonOptions,
    entryPoints: ['src/content/linkedin/index.ts'],
    outfile: 'dist/linkedin.js',
    format: 'iife', // Content scripts need IIFE (LinkedIn feed processing; optional site)
  },
  {
    ...commonOptions,
    entryPoints: ['src/content/claude-filter/index.ts'],
    outfile: 'dist/claude-filter.js',
    format: 'iife', // Content scripts need IIFE (Claude.ai response filter)
  },
  {
    ...commonOptions,
    entryPoints: ['src/background/index.ts'],
    outfile: 'dist/background.js',
    format: isFirefox ? 'iife' : 'esm', // Firefox background scripts need IIFE
  },
  {
    ...commonOptions,
    entryPoints: ['src/popup/popup.ts'],
    outfile: 'dist/popup/popup.js',
  },
  {
    ...commonOptions,
    entryPoints: ['src/dashboard/dashboard.ts'],
    outfile: 'dist/dashboard/dashboard.js',
  },
  {
    ...commonOptions,
    entryPoints: ['src/welcome/welcome.ts'],
    outfile: 'dist/welcome/welcome.js',
  },
];

async function build() {
  copyStatic();

  if (isWatch) {
    const contexts = await Promise.all(
      builds.map(config => esbuild.context(config))
    );

    await Promise.all(contexts.map(ctx => ctx.watch()));
    console.log('Watching for changes...');
  } else {
    await Promise.all(builds.map(config => esbuild.build(config)));
    console.log('Build complete');
  }
}

build().catch(err => {
  console.error(err);
  process.exit(1);
});
