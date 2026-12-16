# GoodNotes

A calm, responsive notes app built with React, Express, and MongoDB Atlas.

## Get started

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and replace `MONGODB_URI` with your MongoDB Atlas connection string. In Atlas, allow your development machine's IP address and create a database user first.
3. Start the frontend and API together with `npm run dev`.
4. Open the Vite URL shown in the terminal (usually `http://localhost:5173`).

The Express API runs on `http://localhost:4000`. To use another API URL, set `VITE_API_URL` in `frontend/.env.local`.

## Features

- Create notes from blank, meeting, and daily journal templates
- Edit, pin, and archive notes; move deleted notes to Trash, restore them, or permanently delete them
- Search notes and organize them into Personal, Work, Ideas, and Journal
- Choose a color for each note; edits save automatically
- Attach PDFs and JPEG, PNG, WebP, or GIF images to notes (up to 10 files, 10 MB each); files are stored in MongoDB Atlas GridFS
- Switch between light and dark themes; your choice is saved in the browser
- Responsive layout for desktop and mobile

Never commit your `.env` file or share your Atlas connection string.
