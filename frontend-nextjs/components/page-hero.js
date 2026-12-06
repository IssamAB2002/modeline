import { Fragment } from "react";
import Link from "next/link";

/**
 * Static `.page-hero` banner: breadcrumb, title with an italic emphasis part,
 * subtitle. The emphasis is a <span> with no id, which main.css styles via
 * `.page-title span:not([id])`, so the main title must stay a text node.
 */
export function PageHero({ crumb, parents = [], title, emphasis, subtitle, className = "" }) {
  const links = [{ href: "/", label: "الرئيسية" }, ...parents];
  return (
    <div className={`page-hero${className ? ` ${className}` : ""}`}>
      {crumb && (
        <div className="breadcrumb">
          {links.map((link) => (
            <Fragment key={link.href}>
              <Link href={link.href}>{link.label}</Link>
              <span aria-hidden="true">·</span>
            </Fragment>
          ))}
          <span>{crumb}</span>
        </div>
      )}
      <h1 className="page-title">
        {title}
        {emphasis ? <>{" "}<span>{emphasis}</span></> : null}
      </h1>
      {subtitle && <p className="page-subtitle">{subtitle}</p>}
    </div>
  );
}
