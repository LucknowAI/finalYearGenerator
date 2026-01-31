# -------- Build Stage --------
FROM node:25-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm install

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

# Replace env at container start
CMD sh -c "sed -i 's|__BACKEND_URL__|'\"$BACKEND_URL\"'|g' /usr/share/nginx/html/env.js && nginx -g 'daemon off;'"

EXPOSE 8080
