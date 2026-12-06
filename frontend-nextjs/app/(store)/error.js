"use client";

// Store pages get their own error boundary so it renders inside the store
// layout and the header/footer stay visible. Same UI as the root boundary.
export { default } from "../error";
