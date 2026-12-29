import './globals.css';
export const metadata = { title: 'Morning Edition AI' };
export default function Layout({ children }) {
  return (<html lang="en"><head>
    <link href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400;6..72,600&family=Instrument+Sans:wght@400;600&display=swap" rel="stylesheet" />
  </head><body>{children}</body></html>);
}
export const viewport = { themeColor: '#17202e' };
