"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCartSnapshot } from "@/lib/cart-store";

// Markup and classes match static-frontend/js/nav.js _buildNav.
const NAV_LINKS = [
  { href: "/", label: "الرئيسية" },
  { href: "/shop", label: "المتجر" },
  { href: "/about", label: "من نحن" },
  { href: "/contact", label: "تواصل معنا" },
];

function NavLinks({ pathname, className }) {
  return (
    <ul className={className}>
      {NAV_LINKS.map(({ href, label }) => {
        const active = pathname === href;
        return (
          <li key={href}>
            <Link href={href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function SiteNavClient({ tagline }) {
  const pathname = usePathname();
  const { count } = useCartSnapshot();
  const [open, setOpen] = useState(false);
  const shellRef = useRef(null);
  const buttonRef = useRef(null);

  // Close the mobile menu on navigation.
  useEffect(() => { setOpen(false); }, [pathname]);

  // Close on outside click and on Escape (focus returns to the toggle).
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (shellRef.current && !shellRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") { setOpen(false); buttonRef.current?.focus(); }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer, { passive: true });
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="nav-shell" ref={shellRef}>
      <nav aria-label="التنقل الرئيسي">
        <Link href="/" className="nav-logo">
          Modeline
          <span>{tagline}</span>
        </Link>

        <NavLinks pathname={pathname} className="nav-links" />

        <div className="nav-actions">
          <Link href="/cart" className="cart-btn" style={{ position: "relative" }} aria-label={count > 0 ? `السلة (${count})` : "السلة"}>
            <span className="nav-icon basket-icon-wrap desktop-hide" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 7h15l-1.5 9h-12z" />
                <path d="M6 7l-2-2" />
                <path d="M9 7V4h6v3" />
                <circle cx="9.5" cy="20" r="1" />
                <circle cx="17.5" cy="20" r="1" />
              </svg>
              <span className="cart-count-badge">{count > 0 ? count : ""}</span>
            </span>
            <span className="nav-action-text">السلة</span>
            <span className="desktop-cart-badge" style={count > 0 ? undefined : { display: "none" }} aria-hidden="true">
              {count}
            </span>
          </Link>
        </div>

        <button
          ref={buttonRef}
          type="button"
          className="nav-hamburger"
          aria-label={open ? "إغلاق القائمة" : "فتح القائمة"}
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="hamburger-icon">
            <span /><span /><span />
          </span>
        </button>

        <div id="mobile-menu" className={open ? "mobile-menu open" : "mobile-menu"}>
          <NavLinks pathname={pathname} className="mobile-nav-links" />
        </div>
      </nav>
    </div>
  );
}
