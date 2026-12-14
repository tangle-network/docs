import React from "react";
import DiscordBanner from "./DiscordBanner";

const Footer = () => {
  return (
    <footer className="w-full pt-2">
      <DiscordBanner />
      <div className="w-full p-4 border-t border-gray-700 shadow bg-tangleLogoTextColor md:flex md:items-center md:justify-between md:p-6 dark:bg-gray-800 dark:border-gray-600">
        <span className="text-sm !text-gray-300 sm:text-center">
          {/* One footer line on every Tangle site; the shared SiteFooter prints the same. */}
          © {new Date().getUTCFullYear()}{" "}
          <a href="https://tangle.tools/" className="hover:underline">
            Tangle
          </a>
        </span>
        <ul className="flex flex-wrap items-center gap-5 mt-3 text-sm font-medium !text-gray-300 sm:mt-0">
          <li>
            <a href="mailto:hello@tangle.tools" className="hover:underline">
              Contact
            </a>
          </li>
          <li>
            <a href="https://app.vanta.com/tangle.tools/trust/kzhjp5g62vhwoalztadtz">
              <img
                src="/soc-2-type-ii.svg"
                alt="SOC 2 Type II"
                width={148}
                height={54}
              />
            </a>
          </li>
        </ul>
      </div>
    </footer>
  );
};

export default Footer;
