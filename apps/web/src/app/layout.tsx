import { ClerkProvider } from "@clerk/nextjs";
import { identity } from "@/lib/identity";
import { appIcons } from "@/lib/app-metadata";
import "./globals.css";

export const metadata = { icons: appIcons("hub") };

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {identity().mode === "clerk" ? (
          <ClerkProvider
            signInUrl="/sign-in"
            signUpUrl="/sign-up"
            afterSignOutUrl="/"
            appearance={{
              variables: { colorPrimary: "#006d68", borderRadius: "0.75rem" },
            }}
          >
            {children}
          </ClerkProvider>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
