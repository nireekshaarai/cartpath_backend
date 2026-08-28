
import driver from "./db.js";

async function seed() {
  const session = driver.session();

  try {
    console.log("Clearing old data...");

    await session.run("MATCH (n) DETACH DELETE n");


    // =====================================================
    // PRODUCTS
    // =====================================================

    console.log("Creating products...");

    const products = [
      {
        name: "Wireless Mouse",
        price: 799,
        category: "Electronics",
      },
      {
        name: "Mechanical Keyboard",
        price: 2499,
        category: "Electronics",
      },
      {
        name: "USB-C Hub",
        price: 1299,
        category: "Electronics",
      },
      {
        name: "Laptop Stand",
        price: 999,
        category: "Electronics",
      },
      {
        name: "Webcam HD",
        price: 1899,
        category: "Electronics",
      },
      {
        name: "Noise Cancelling Headphones",
        price: 4999,
        category: "Electronics",
      },
      {
        name: "Desk Lamp",
        price: 699,
        category: "Electronics",
      },
      {
        name: "Monitor Arm",
        price: 1599,
        category: "Electronics",
      },
      {
        name: "Bluetooth Speaker",
        price: 2199,
        category: "Electronics",
      },
      {
        name: "Phone Case",
        price: 399,
        category: "Electronics",
      },

      {
        name: "Yoga Mat",
        price: 899,
        category: "Fitness",
      },
      {
        name: "Water Bottle",
        price: 449,
        category: "Fitness",
      },
      {
        name: "Running Shoes",
        price: 3499,
        category: "Fitness",
      },
      {
        name: "Backpack",
        price: 1999,
        category: "Fitness",
      },
      {
        name: "Sunglasses",
        price: 1299,
        category: "Fitness",
      },

      {
        name: "Coffee Grinder",
        price: 2299,
        category: "Kitchen",
      },
      {
        name: "French Press",
        price: 1199,
        category: "Kitchen",
      },
      {
        name: "Travel Mug",
        price: 599,
        category: "Kitchen",
      },
      {
        name: "Blender",
        price: 2999,
        category: "Kitchen",
      },
      {
        name: "Air Fryer",
        price: 5499,
        category: "Kitchen",
      },
    ];


    // =====================================================
    // CREATE PRODUCTS + CATEGORY RELATIONSHIPS
    // =====================================================

    for (const p of products) {

      await session.run(
        `
        MERGE (c:Category {name: $category})

        CREATE (pr:Product {
          name: $name,
          price: $price
        })

        CREATE (pr)-[:BELONGS_TO]->(c)
        `,
        {
          name: p.name,
          price: p.price,
          category: p.category,
        }
      );
    }


    // =====================================================
    // CREATE CUSTOMERS
    // =====================================================

    console.log("Creating customers...");

    for (let i = 1; i <= 15; i++) {

      await session.run(
        "CREATE (:Customer {name: $name})",
        {
          name: `Customer${i}`,
        }
      );

    }


    // =====================================================
    // CREATE RANDOM PURCHASES
    // =====================================================

    console.log("Creating random purchases...");

    const result = await session.run(
      "MATCH (p:Product) RETURN p.name AS name"
    );

    const productNames = result.records.map(
      (r) => r.get("name")
    );


    for (let i = 1; i <= 15; i++) {

      const shuffled = [...productNames].sort(
        () => 0.5 - Math.random()
      );

      const count =
        3 + Math.floor(Math.random() * 4);

      const picks = shuffled.slice(0, count);


      for (const p of picks) {

        await session.run(
          `
          MATCH (c:Customer {name: $cust}),
                (pr:Product {name: $prod})

          CREATE (c)-[:PURCHASED]->(pr)
          `,
          {
            cust: `Customer${i}`,
            prod: p,
          }
        );

      }
    }


    console.log("Seeding complete!");

  } catch (err) {

    console.error(
      "Seeding failed:",
      err.message
    );

  } finally {

    await session.close();
    await driver.close();

  }
}

seed();

