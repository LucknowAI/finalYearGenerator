# -------- Build Stage --------
# Node 24 is an LTS line (odd-numbered majors like 25 are short-lived)
FROM node:24-alpine AS build

WORKDIR /app

# npm ci installs exactly what package-lock.json pins, and fails if it is out of date
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build


# -------- Serve Stage --------
FROM nginx:alpine

# Copy build
COPY --from=build /app/build /usr/share/nginx/html

# Copy nginx config
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy env template
COPY public/env.js /usr/share/nginx/html/env.js

# Replace env at container start. Without the two SUPABASE values team projects stay off.
CMD sh -c "sed -i 's|__BACKEND_URL__|'\"$BACKEND_URL\"'|g; s|__SUPABASE_URL__|'\"$SUPABASE_URL\"'|g; s|__SUPABASE_ANON_KEY__|'\"$SUPABASE_ANON_KEY\"'|g' /usr/share/nginx/html/env.js && nginx -g 'daemon off;'"

EXPOSE 8080
