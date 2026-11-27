import { Link } from "react-router-dom";

const discoveryItems = [
  {
    title: "Exercises",
    description: "Browse exercises and build a library that fits your training.",
    to: "/exercises",
    linkLabel: "Explore exercises",
  },
  {
    title: "Workouts",
    description: "Find and organize workouts for your fitness routine.",
    to: "/workouts",
    linkLabel: "Explore workouts",
  },
  {
    title: "Plans",
    description: "Discover structured plans to guide your training.",
    to: "/plans",
    linkLabel: "Explore plans",
  },
];

const Home = () => {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <header className="mb-8 sm:mb-10">
        <h1 className="text-3xl font-semibold tracking-tight text-text sm:text-4xl">
          Welcome to Fitness App
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-text-secondary">
          Explore exercises, workouts, and plans to support your fitness journey.
        </p>
      </header>

      <section aria-label="Explore fitness content" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {discoveryItems.map((item) => (
          <article
            key={item.title}
            className="flex min-h-44 flex-col items-start rounded-lg border border-border bg-surface p-5 sm:p-6"
          >
            <h2 className="text-lg font-semibold text-text">{item.title}</h2>
            <p className="mt-2 flex-1 text-sm leading-6 text-text-secondary">
              {item.description}
            </p>
            <Link
              to={item.to}
              className="mt-5 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
            >
              {item.linkLabel}
            </Link>
          </article>
        ))}
      </section>
    </div>
  );
};

export default Home;
