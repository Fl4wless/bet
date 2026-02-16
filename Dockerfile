FROM mcr.microsoft.com/playwright:v1.41.0-jammy

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies (Node.js)
RUN npm install

# Copy source code
COPY . .

# Create directory for screenshots and set permissions
RUN mkdir -p screenshots && chmod 777 screenshots

# Default environment for Docker
ENV HEADLESS_MODE=true

# Start the bot
CMD ["node", "index.js"]
