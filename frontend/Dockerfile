# Serves the pre-built Vite bundle (frontend/dist) with Nginx.
# Use this when registry.npmjs.org is restricted/blocked inside Docker.
# Rebuild dist first with: $env:VITE_API_URL='/api'; npm run build
# (For CI or open networks, see Dockerfile.multistage.)
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
