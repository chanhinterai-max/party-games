const title = "Hunter's Ree Ree Khao San";
const description = 'Run the circle. When the hunter wakes, animals in the catching area drink.';

export const metadata = {
  title: title + ' · Party Animal',
  description,
  openGraph: { title, description, siteName: 'Party Animal', type: 'website' },
  twitter: { card: 'summary', title, description },
};

export default function HuntersLayout({ children }) {
  return children;
}
