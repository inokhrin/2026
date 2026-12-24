export const sources = [
  { id: 'nytimes', label: 'NYT', name: 'The New York Times', domain: 'nytimes.com' },
  { id: 'cnn', label: 'CNN', name: 'CNN', domain: 'cnn.com' },
  { id: 'foxnews', label: 'Fox News', name: 'Fox News', domain: 'foxnews.com' },
];

export const archive = new URL('../data/archive/', import.meta.url);

export function archiveItem(source) {
  return `${source.id}-2026`;
}

export function archiveInventory(source) {
  return new URL(source.id === 'nytimes' ? 'metadata.json' : `${source.id}.metadata.json`, archive);
}

export function capturePattern(source) {
  return new RegExp(`^${source.id}-(2026-\\d{2}-\\d{2})T[\\d:.+-]+\\.hyperlinks\\.json$`);
}
