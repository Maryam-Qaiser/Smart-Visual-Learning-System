import React from "react";
import { motion } from "framer-motion";

/* Shared easing + variants so every page moves the same way. */
export const EASE = [0.16, 1, 0.3, 1];

export const pageVariants = {
  initial: { opacity: 0, y: 22 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
  exit: { opacity: 0, y: -14, transition: { duration: 0.22, ease: "easeIn" } },
};

const sectionVariants = {
  hidden: { opacity: 0, y: 44 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.8, ease: EASE, when: "beforeChildren", staggerChildren: 0.09 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 26, scale: 0.97 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.6, ease: EASE } },
};

const VIEWPORT = { once: true, amount: 0.12, margin: "0px 0px -5% 0px" };

/* Drop-in replacement for <section>: fades up when scrolled into view and
   staggers any <Item> children inside it. */
export function Section({ children, ...props }) {
  return (
    <motion.section variants={sectionVariants} initial="hidden" whileInView="show" viewport={VIEWPORT} {...props}>
      {children}
    </motion.section>
  );
}

/* Wrapper around a card. It is a separate element so Framer's inline transform
   never fights the card's own CSS hover transform. */
export function Item({ children, className = "" }) {
  return (
    <motion.div className={("mi " + className).trim()} variants={itemVariants}>
      {children}
    </motion.div>
  );
}
