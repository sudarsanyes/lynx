import type { ProviderId, Track } from "@lynx/contracts";

const mockProviderId: ProviderId = "mock";

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&apos;",
    };
    return entities[character];
  });
}

/** Local, monochrome mock cover derived from the album name (no external image service). */
function createMockAlbumArtwork(album: string): string {
  const hash = [...album].reduce((value, character) =>
    ((value * 31) + character.charCodeAt(0)) >>> 0, 7);
  const lightness = 38 + (hash % 25);
  const offset = 80 + (hash % 350);
  const safeAlbum = escapeXml(album.toLowerCase());
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
    <defs><linearGradient id="shade" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#101010"/><stop offset="1" stop-color="hsl(0 0% ${lightness}%)"/></linearGradient><pattern id="grain" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".6" fill="#fff" opacity=".13"/></pattern></defs>
    <rect width="512" height="512" fill="url(#shade)"/><rect width="512" height="512" fill="url(#grain)"/>
    <circle cx="${offset}" cy="218" r="184" fill="none" stroke="#fff" stroke-opacity=".68" stroke-width="2"/>
    <circle cx="${offset}" cy="218" r="148" fill="none" stroke="#fff" stroke-opacity=".37" stroke-width="1"/>
    <circle cx="${offset}" cy="218" r="92" fill="none" stroke="#fff" stroke-opacity=".56" stroke-width="2"/>
    <circle cx="${offset}" cy="218" r="18" fill="#eee" fill-opacity=".78"/>
    <path d="M0 400 512 265v247H0z" fill="#000" fill-opacity=".48"/>
    <text x="34" y="445" fill="#fff" font-family="Arial,sans-serif" font-size="25" letter-spacing="3">SIDE A</text>
    <text x="34" y="480" fill="#ddd" font-family="Arial,sans-serif" font-size="14" letter-spacing="2">${safeAlbum}</text>
  </svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Local fixture catalogue used only by the backend mock provider. */
const mockTracks: Track[] = [
  { id: "mock-1", providerId: mockProviderId, providerTrackId: "1", title: "Vaanil Oru Nila", artist: "Arun Prakash", album: "Nilavu Dreams", genre: "Melody", language: "Tamil", releaseYear: 2015, durationMs: 252_000 },
  { id: "mock-2", providerId: mockProviderId, providerTrackId: "2", title: "Kadhal Mazhai", artist: "Priya Raman", album: "Rain Notes", genre: "Romance", language: "Tamil", releaseYear: 2018, durationMs: 238_000 },
  { id: "mock-3", providerId: mockProviderId, providerTrackId: "3", title: "Thendral Vandhadhu", artist: "Kavin Raj", album: "Summer Breeze", genre: "Melody", language: "Tamil", releaseYear: 2017, durationMs: 261_000 },
  { id: "mock-4", providerId: mockProviderId, providerTrackId: "4", title: "Puthu Vidiyal", artist: "Ananya Devi", album: "Morning Light", genre: "Inspirational", language: "Tamil", releaseYear: 2020, durationMs: 225_000 },
  { id: "mock-5", providerId: mockProviderId, providerTrackId: "5", title: "Minnal Pole", artist: "Vikram K", album: "Electro Beat", genre: "Dance", language: "Tamil", releaseYear: 2021, durationMs: 216_000 },
  { id: "mock-6", providerId: mockProviderId, providerTrackId: "6", title: "Kaatrin Mozhi", artist: "Deepa Shree", album: "Nature Tunes", genre: "Folk", language: "Tamil", releaseYear: 2016, durationMs: 249_000 },
  { id: "mock-7", providerId: mockProviderId, providerTrackId: "7", title: "Uyirin Osai", artist: "Hari Varman", album: "Heartbeat", genre: "Melody", language: "Tamil", releaseYear: 2019, durationMs: 258_000 },
  { id: "mock-8", providerId: mockProviderId, providerTrackId: "8", title: "Nadhiyin Payanam", artist: "Sahana", album: "River Stories", genre: "Classical", language: "Tamil", releaseYear: 2014, durationMs: 302_000 },
  { id: "mock-9", providerId: mockProviderId, providerTrackId: "9", title: "Iravu Neram", artist: "Ajay Kumar", album: "Moonlight", genre: "LoFi", language: "Tamil", releaseYear: 2022, durationMs: 231_000 },
  { id: "mock-10", providerId: mockProviderId, providerTrackId: "10", title: "Siragugal", artist: "Nithya S", album: "Freedom", genre: "Pop", language: "Tamil", releaseYear: 2018, durationMs: 220_000 },
  { id: "mock-11", providerId: mockProviderId, providerTrackId: "11", title: "Azhagiya Vennila", artist: "Arun Prakash", album: "Nilavu Dreams", genre: "Melody", language: "Tamil", releaseYear: 2015, durationMs: 248_000 },
  { id: "mock-12", providerId: mockProviderId, providerTrackId: "12", title: "Manadhin Geetham", artist: "Priya Raman", album: "Heart Strings", genre: "Romance", language: "Tamil", releaseYear: 2019, durationMs: 251_000 },
  { id: "mock-13", providerId: mockProviderId, providerTrackId: "13", title: "Kadalora Kaatru", artist: "Kavin Raj", album: "Blue Waves", genre: "Folk", language: "Tamil", releaseYear: 2016, durationMs: 237_000 },
  { id: "mock-14", providerId: mockProviderId, providerTrackId: "14", title: "Vidiyum Neram", artist: "Ananya Devi", album: "Morning Light", genre: "Inspirational", language: "Tamil", releaseYear: 2020, durationMs: 240_000 },
  { id: "mock-15", providerId: mockProviderId, providerTrackId: "15", title: "Oliyin Payanam", artist: "Vikram K", album: "Future Beats", genre: "Electronic", language: "Tamil", releaseYear: 2021, durationMs: 224_000 },
  { id: "mock-16", providerId: mockProviderId, providerTrackId: "16", title: "Malarin Vaasam", artist: "Deepa Shree", album: "Nature Tunes", genre: "Folk", language: "Tamil", releaseYear: 2016, durationMs: 263_000 },
  { id: "mock-17", providerId: mockProviderId, providerTrackId: "17", title: "Kanavin Veli", artist: "Hari Varman", album: "Dreamscape", genre: "Pop", language: "Tamil", releaseYear: 2022, durationMs: 229_000 },
  { id: "mock-18", providerId: mockProviderId, providerTrackId: "18", title: "Yazh Isai", artist: "Sahana", album: "Ancient Echoes", genre: "Classical", language: "Tamil", releaseYear: 2013, durationMs: 312_000 },
  { id: "mock-19", providerId: mockProviderId, providerTrackId: "19", title: "Megam Varudhu", artist: "Ajay Kumar", album: "Cloud Journey", genre: "LoFi", language: "Tamil", releaseYear: 2021, durationMs: 222_000 },
  { id: "mock-20", providerId: mockProviderId, providerTrackId: "20", title: "Payanam Thodarum", artist: "Nithya S", album: "Road Stories", genre: "Indie", language: "Tamil", releaseYear: 2020, durationMs: 245_000 },
  { id: "mock-21", providerId: mockProviderId, providerTrackId: "21", title: "Thenralin Paadal", artist: "Arun Prakash", album: "Sky Notes", genre: "Melody", language: "Tamil", releaseYear: 2017, durationMs: 241_000 },
  { id: "mock-22", providerId: mockProviderId, providerTrackId: "22", title: "Pookkal Pesum", artist: "Priya Raman", album: "Flower Tales", genre: "Romance", language: "Tamil", releaseYear: 2018, durationMs: 233_000 },
  { id: "mock-23", providerId: mockProviderId, providerTrackId: "23", title: "Oru Naal Mazhai", artist: "Kavin Raj", album: "Rain Diaries", genre: "Melody", language: "Tamil", releaseYear: 2020, durationMs: 256_000 },
  { id: "mock-24", providerId: mockProviderId, providerTrackId: "24", title: "Nenjil Oru Ragam", artist: "Ananya Devi", album: "Soul Tunes", genre: "Soft Rock", language: "Tamil", releaseYear: 2019, durationMs: 247_000 },
  { id: "mock-25", providerId: mockProviderId, providerTrackId: "25", title: "Velicham", artist: "Vikram K", album: "Future Beats", genre: "Electronic", language: "Tamil", releaseYear: 2022, durationMs: 219_000 },
];

/** Fixtures share one cover per album; the URLs are inline local SVGs. */
export const mockCatalogue: Track[] = mockTracks.map((track) => ({
  ...track,
  artworkUrl: createMockAlbumArtwork(track.album),
}));
