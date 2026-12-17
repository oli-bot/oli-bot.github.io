#!/usr/bin/env bash
set -euo pipefail

node --test .github/tests/blog.test.cjs
JEKYLL_ENV=production bundle exec jekyll build "$@"

for css in _site/assets/css/*.css; do
  bundle exec sass --style=compressed --no-source-map "$css" "$css.min"
  mv "$css.min" "$css"
done
for js in _site/assets/js/*.js; do
  npx --yes terser@5 "$js" --compress --mangle --output "$js.min"
  mv "$js.min" "$js"
done
node .github/scripts/fingerprint-assets.cjs _site

# External availability is outside our control; validate internal links on the exact artifact.
gem install html-proofer -v '~> 5.0' --no-document
htmlproofer ./_site --disable-external --allow-hash-href
