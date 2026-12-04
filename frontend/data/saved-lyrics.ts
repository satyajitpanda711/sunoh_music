export interface SavedLyricItem {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  album: string;
  color: string;
  snippet: string;
  lyrics: string;
}

export const DUMMY_SAVED_LYRICS: SavedLyricItem[] = [
  {
    id: "lyric-alag-aasmaan",
    videoId: "vA86QFrXoho",
    title: "Alag Aasmaan",
    artist: "Anuv Jain",
    album: "Alag Aasmaan",
    color: "#5c4a6b",
    snippet: "Nayi jagah pe naye log hain, par dil mein ab bhi tum ho...",
    lyrics: `Nayi jagah pe naye log hain
Par dil mein ab bhi tum ho
Baatein adhoori si reh gayi
Par yaadon mein ab bhi tum ho

Chhat par khade hum dono
Dekhein wohi chaand aur taare
Alag aasmaan ke neeche
Phir bhi saath hain hum saare

Waqt guzarta jaayega
Faasle badhte jaayenge
Par jab bhi gaana yeh bajega
Hum phir se mil jaayenge`,
  },
  {
    id: "lyric-dna",
    videoId: "SxAvr92fRg4",
    title: "DNA",
    artist: "BTS",
    album: "Love Yourself 結 'Answer'",
    color: "#8b4f78",
    snippet: "From the day the universe was formed, everything was destined...",
    lyrics: `At first sight, I could recognize you
As if we were calling for each other
The DNA in my veins tells me
That it's you I was looking all over for

Our meeting is like a mathematical formula
Commandments of religion, providence of the universe
The evidence of fate given to me
You're the source of my dream

Don't worry, love
None of this is a coincidence
We're totally different, baby
Because we're the two who found our destiny`,
  },
  {
    id: "lyric-kesariya",
    videoId: "BddP6PYo2gs",
    title: "Kesariya",
    artist: "Arijit Singh",
    album: "Brahmāstra",
    color: "#8f3f18",
    snippet: "Kesariya tera ishq hai piya, rang jaaun jo main haath lagaun...",
    lyrics: `Mujhko itna bataye koyi
Kaise tujhse dil na lagaye koyi
Rabba ne tujhko banane mein
Kar di hain husn ki khaali tijoriyan

Kaajal ki siyaahi se likhi
Hain tune jaane kitno ki love storiyan
Kesariya tera ishq hai piya
Rang jaaun jo main haath lagaun

Din beete saara teri fikr mein
Rain saari teri khair manaun`,
  },
];
