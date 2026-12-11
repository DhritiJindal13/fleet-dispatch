# AI Prompts Used – Live Fleet Dispatch Console

The following prompts are reconstructed and polished versions of the instructions used during AI-assisted development.

## 1. Planning the Project

"I'm building a live fleet dispatch system for my assignment. I need a dispatcher dashboard, a driver-side application, a backend, and a simulator for multiple drivers. Help me decide how to structure the project and connect all these parts. I want to use free tools wherever possible, and I'd prefer to build it step by step rather than trying to implement everything at once."

## 2. Working on the Backend

"Help me implement the backend for this project. I need drivers to continuously send their GPS locations, orders to be created and assigned, and delivery statuses to be updated. I also want the location data saved so I can see where a driver has travelled. One important thing is that two dispatchers should never be able to assign the same driver to different orders at the same time. Please account for that while implementing the assignment logic."

## 3. Building the Simulator and Frontend

"I want the simulator to feel like an actual fleet operating in a city, not just a collection of dots moving randomly on a map. Help me make the drivers follow real road routes and send location updates regularly. Also include occasional GPS inaccuracies and signal drops. On the frontend, I want to see the drivers moving live, view delivery zones, create orders, and click on a driver to see more details about their route."

## 4. Adding AI Features

"I want to add an AI feature that recommends the best three drivers for an order instead of simply assigning the nearest one. It should consider distance, availability, estimated arrival time, and delivery deadlines. Explain why each driver is recommended. I also want an Operations Copilot that can answer questions using the current data in the system. Make sure it doesn't invent information and has a fallback if the AI service fails."

## 5. Debugging and Testing

"Help me test the complete application against the assignment requirements. I especially want to check whether simultaneous assignment requests are handled correctly, whether the driver and dispatcher applications stay in sync, and whether the AI recommendations can be compared with a nearest-driver approach. When something fails, help me identify the actual cause and fix it without unnecessarily changing parts of the project that are already working. Also help me document the results and limitations honestly."
