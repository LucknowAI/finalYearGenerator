# -------- Build Stage --------
FROM node:25-alpine AS build

# Accept build argument with default value
ARG REACT_APP_BACKEND_URL=https://finalyeargenerator-506068601490.asia-south1.run.app
ENV REACT_APP_BACKEND_URL=$REACT_APP_BACKEND_URL

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build


# -------- Serve Stage --------
FROM nginx:alpine

COPY --from=build /app/build /usr/share/nginx/html

# React Router support
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
