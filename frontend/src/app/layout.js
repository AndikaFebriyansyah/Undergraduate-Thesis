import { Inter, Montserrat } from "next/font/google";
import "./globals.css";

// Menginisialisasi fon dengan variabel CSS
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const montserrat = Montserrat({
  subsets: ["latin"],
  variable: "--font-montserrat",
  display: "swap",
});

export const metadata = {
  title: "Sistem Idenfikasi Sidik Jari SNN",
  description: "Dasbor Pengenalan Sidik Jari",
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <head>
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"
        />
      </head>
      {/* Memasukkan kedua variabel fon, lalu menetapkan 'font-sans' (Inter) sebagai fon default seluruh web */}
      <body
        className={`${inter.variable} ${montserrat.variable} font-sans antialiased bg-slate-50 text-slate-900`}
      >
        {children}
      </body>
    </html>
  );
}
