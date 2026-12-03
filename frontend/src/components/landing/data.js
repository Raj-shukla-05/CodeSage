import {
  Zap, ShieldCheck, TrendingUp, Users, Lock, Puzzle,
} from 'lucide-react';

export const NAV_LINKS = [
  {
    label: 'Product',
    items: [
      { title: 'AI Code Review', desc: 'Instant feedback on every pull request', href: '#features' },
      { title: 'Security Scanning', desc: 'Catch vulnerabilities before they ship', href: '#showcase' },
      { title: 'Insights & Metrics', desc: 'Track code quality over time', href: '#workflow' },
    ],
  },
  {
    label: 'Solutions',
    items: [
      { title: 'For Individuals', desc: 'Level up your personal projects', href: '#pricing' },
      { title: 'For Teams', desc: 'Consistent reviews across your org', href: '#pricing' },
      { title: 'For Enterprise', desc: 'SSO, SLA and dedicated support', href: '#pricing' },
    ],
  },
  {
    label: 'Resources',
    items: [
      { title: 'Documentation', desc: 'Guides and API reference', href: '#faq' },
      { title: 'Customer Stories', desc: 'How teams ship faster', href: '#testimonials' },
      { title: 'FAQ', desc: 'Answers to common questions', href: '#faq' },
    ],
  },
];

export const FEATURES = [
  { icon: Zap, title: 'Instant Feedback', desc: 'Get detailed code reviews in seconds, not hours.' },
  { icon: ShieldCheck, title: 'Find Real Issues', desc: 'Detect bugs, security risks, and performance bottlenecks.' },
  { icon: TrendingUp, title: 'Improve Faster', desc: 'Follow actionable suggestions to level up your code.' },
  { icon: Users, title: 'Boost Productivity', desc: 'Spend less time debugging and more time building.' },
  { icon: Lock, title: 'Enterprise Ready', desc: 'Secure, reliable, and built for teams of any size.' },
  { icon: Puzzle, title: 'Seamless Integrations', desc: 'Works with your favorite tools and workflows.' },
];

export const SHOWCASE_POINTS = [
  'Detailed explanations for every issue',
  'Inline suggestions and code examples',
  'Security & performance analysis',
  'Track progress with insightful metrics',
];

export const WORKFLOW_POINTS = [
  'Reviews every pull request automatically',
  'Clear status checks on each changed file',
  'AI suggestions threaded into your comments',
  'Apply fixes with a single click',
];

export const TESTIMONIALS = [
  {
    quote: 'CodeReviewAI has completely changed how our team reviews code. It’s fast, accurate, and incredibly helpful!',
    name: 'Arjun Mehta', role: 'Senior Developer', company: 'Northwind Labs', initials: 'AM',
  },
  {
    quote: 'Finally, an AI reviewer that understands real-world development. A must-have for any serious dev team.',
    name: 'Priya Sharma', role: 'Full Stack Developer', company: 'Brightline', initials: 'PS',
  },
  {
    quote: 'Superb tool! It catches issues I miss and helps me write better code every day.',
    name: 'Rohan Kapoor', role: 'Independent Developer', company: 'Freelance', initials: 'RK',
  },
];

export const PLANS = [
  {
    name: 'Free', tagline: 'Perfect for individual developers', price: '$0', period: '/ month',
    features: ['Review up to 50 PRs/month', 'Basic AI suggestions', 'Community support'],
    cta: 'Get Started Free', variant: 'solid',
  },
  {
    name: 'Pro', tagline: 'For serious developers and teams', price: '$12', period: '/ month',
    features: ['Unlimited PR reviews', 'Advanced AI insights', 'Priority support'],
    cta: 'Upgrade to Pro', variant: 'solid', featured: true,
  },
  {
    name: 'Enterprise', tagline: 'For large teams and organizations', price: 'Let’s Talk',
    features: ['Custom solutions', 'Dedicated support', 'SLA & more'],
    cta: 'Contact Sales', variant: 'outline',
  },
];

export const FAQS = [
  {
    q: 'Is CodeReviewAI free to use?',
    a: 'Yes. The Free plan includes up to 50 pull request reviews per month with basic AI suggestions — no credit card required. Upgrade to Pro any time for unlimited reviews.',
  },
  {
    q: 'Can I use it with private repositories?',
    a: 'Absolutely. CodeReviewAI works with both public and private repositories. Access is scoped to the repositories you explicitly grant, and you can revoke it at any time.',
  },
  {
    q: 'Does it support all programming languages?',
    a: 'We support all major languages including JavaScript, TypeScript, Python, Java, Go, Rust, C#, C++, PHP and Ruby, plus common config formats like YAML and Dockerfiles.',
  },
  {
    q: 'How secure is my code?',
    a: 'Your code is encrypted in transit and at rest, processed in isolated environments, and never used to train models. Enterprise plans add SSO, audit logs and data-residency options.',
  },
];
