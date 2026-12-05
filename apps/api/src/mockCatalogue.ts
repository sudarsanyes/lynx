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

/** Local fixture catalogue supplied for mock mood curation. */
const mockTracks = [
  { id: 11, title: "Adiye", artist: "Sid Sriram", album: "Kadal", year: 2013, genre: "Romance", language: "Tamil" },
  { id: 12, title: "Nenjukulle", artist: "Shakthisree Gopalan", album: "Kadal", year: 2013, genre: "Melody", language: "Tamil" },
  { id: 13, title: "Hosanna", artist: "Vijay Prakash", album: "Vinnaithaandi Varuvaayaa", year: 2010, genre: "Romance", language: "Tamil" },
  { id: 14, title: "Omana Penne", artist: "Benny Dayal", album: "Vinnaithaandi Varuvaayaa", year: 2010, genre: "Melody", language: "Tamil" },
  { id: 15, title: "Mannipaaya", artist: "A. R. Rahman", album: "Vinnaithaandi Varuvaayaa", year: 2010, genre: "Romance", language: "Tamil" },
  { id: 16, title: "Mental Manadhil", artist: "A. R. Rahman", album: "OK Kanmani", year: 2015, genre: "Pop", language: "Tamil" },
  { id: 17, title: "Parandhu Sella Vaa", artist: "Karthik", album: "OK Kanmani", year: 2015, genre: "Melody", language: "Tamil" },
  { id: 18, title: "Kaara Aattakkaara", artist: "Aaryan Dinesh", album: "OK Kanmani", year: 2015, genre: "Folk", language: "Tamil" },
  { id: 19, title: "Roja Jaaneman", artist: "S. P. Balasubrahmanyam", album: "Roja", year: 1992, genre: "Melody", language: "Tamil" },
  { id: 20, title: "Chinna Chinna Aasai", artist: "Minmini", album: "Roja", year: 1992, genre: "Folk", language: "Tamil" },
  { id: 21, title: "Kannalane", artist: "K. S. Chithra", album: "Bombay", year: 1995, genre: "Romance", language: "Tamil" },
  { id: 22, title: "Uyire Uyire", artist: "Hariharan", album: "Bombay", year: 1995, genre: "Melody", language: "Tamil" },
  { id: 23, title: "Ennavale Adi Ennavale", artist: "Unnikrishnan", album: "Kadhalan", year: 1994, genre: "Romance", language: "Tamil" },
  { id: 24, title: "Mukkabla", artist: "Mano", album: "Kadhalan", year: 1994, genre: "Dance", language: "Tamil" },
  { id: 25, title: "Urvasi Urvasi", artist: "A. R. Rahman", album: "Kadhalan", year: 1994, genre: "Pop", language: "Tamil" },
  { id: 26, title: "June Ponal", artist: "Krish", album: "Unnale Unnale", year: 2007, genre: "Romance", language: "Tamil" },
  { id: 27, title: "Mudhal Mazhai", artist: "Hariharan", album: "Bheema", year: 2008, genre: "Melody", language: "Tamil" },
  { id: 28, title: "Suttrum Vizhi", artist: "Sriram Parthasarathy", album: "Ghajini", year: 2005, genre: "Romance", language: "Tamil" },
  { id: 29, title: "Oru Maalai", artist: "Karthik", album: "Ghajini", year: 2005, genre: "Melody", language: "Tamil" },
  { id: 30, title: "Andangkaaka", artist: "Jassie Gift", album: "Anniyan", year: 2005, genre: "Dance", language: "Tamil" },
  { id: 31, title: "Kadhal Vaithu", artist: "Vijay Yesudas", album: "Deepavali", year: 2007, genre: "Romance", language: "Tamil" },
  { id: 32, title: "Loosu Penne", artist: "Silambarasan", album: "Vallavan", year: 2006, genre: "Pop", language: "Tamil" },
  { id: 33, title: "Evano Oruvan", artist: "Swarnalatha", album: "Alaipayuthey", year: 2000, genre: "Melody", language: "Tamil" },
  { id: 34, title: "Pachchai Nirame", artist: "Hariharan", album: "Alaipayuthey", year: 2000, genre: "Romance", language: "Tamil" },
  { id: 35, title: "Snehithane", artist: "Sadhana Sargam", album: "Alaipayuthey", year: 2000, genre: "Melody", language: "Tamil" },
  { id: 36, title: "Thalli Pogathey", artist: "Sid Sriram", album: "Achcham Yenbadhu Madamaiyada", year: 2016, genre: "Romance", language: "Tamil" },
  { id: 37, title: "Maruvaarthai", artist: "Sid Sriram", album: "Enai Noki Paayum Thota", year: 2019, genre: "Melody", language: "Tamil" },
  { id: 38, title: "Rowdy Baby", artist: "Dhanush", album: "Maari 2", year: 2018, genre: "Dance", language: "Tamil" },
  { id: 39, title: "Donu Donu Donu", artist: "Anirudh Ravichander", album: "Maari", year: 2015, genre: "Dance", language: "Tamil" },
  { id: 40, title: "Selfie Pulla", artist: "Vijay", album: "Kaththi", year: 2014, genre: "Dance", language: "Tamil" },
  { id: 41, title: "Google Google", artist: "Vijay", album: "Thuppakki", year: 2012, genre: "Dance", language: "Tamil" },
  { id: 42, title: "Aaluma Doluma", artist: "Anirudh Ravichander", album: "Vedalam", year: 2015, genre: "Mass", language: "Tamil" },
  { id: 43, title: "Kannana Kanne", artist: "Sid Sriram", album: "Viswasam", year: 2019, genre: "Melody", language: "Tamil" },
  { id: 44, title: "Kutti Story", artist: "Vijay", album: "Master", year: 2021, genre: "Motivation", language: "Tamil" },
  { id: 45, title: "Pathala Pathala", artist: "Kamal Haasan", album: "Vikram", year: 2022, genre: "Mass", language: "Tamil" },
  { id: 46, title: "Once Upon a Time", artist: "Anirudh Ravichander", album: "Vikram", year: 2022, genre: "Rock", language: "Tamil" },
  { id: 47, title: "Hukum", artist: "Anirudh Ravichander", album: "Jailer", year: 2023, genre: "Mass", language: "Tamil" },
  { id: 48, title: "Kaavaalaa", artist: "Shilpa Rao", album: "Jailer", year: 2023, genre: "Dance", language: "Tamil" },
  { id: 49, title: "Naa Ready", artist: "Vijay", album: "Leo", year: 2023, genre: "Mass", language: "Tamil" },
  { id: 50, title: "Badass", artist: "Anirudh Ravichander", album: "Leo", year: 2023, genre: "Rock", language: "Tamil" },
];

/** Durations are mock playback values; artwork is generated locally by album. */
export const mockCatalogue: Track[] = mockTracks.map((track) => ({
  id: `mock-${track.id}`,
  providerId: mockProviderId,
  providerTrackId: String(track.id),
  title: track.title,
  artist: track.artist,
  album: track.album,
  genre: track.genre,
  language: track.language,
  releaseYear: track.year,
  durationMs: 210_000 + ((track.id * 7_919) % 80_000),
  artworkUrl: createMockAlbumArtwork(track.album),
}));
