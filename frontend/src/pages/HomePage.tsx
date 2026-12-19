import { motion, useReducedMotion } from 'framer-motion'

export function HomePage() {
  const reduceMotion = useReducedMotion()

  return (
    <motion.section
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="max-w-xl"
    >
      <h1 className="text-4xl font-semibold tracking-tight text-slate-900">SkyGuard AI</h1>
      <p className="mt-4 text-lg leading-relaxed text-slate-600">
        The application foundation is ready for development.
      </p>
    </motion.section>
  )
}
