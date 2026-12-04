#!/usr/bin/env bash
set -euo pipefail

node --test .github/tests/blog.test.cjs
JEKYLL_ENV=production bundle exec jekyll build "$@"

css=_site/assets/css/style.css
bundle exec sass --style=compressed --no-source-map "$css" "$css.min"
mv "$css.min" "$css"
node .github/scripts/fingerprint-assets.cjs _site

# External availability is outside our control; validate internal links on the exact artifact.
gem install html-proofer -v '~> 5.0' --no-document
htmlproofer ./_site --disable-external --allow-hash-href
