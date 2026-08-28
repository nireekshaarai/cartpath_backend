import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import driver from "./db.js";
import { requireAuth } from "./auth-middleware.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const toNum = (val) => (val && val.toNumber ? val.toNumber() : val);

/* ---------------- PRODUCTS ---------------- */

app.get("/api/products", async (req, res) => {
  const session = driver.session();

  try {
    const result = await session.run(`
      MATCH (p:Product)-[:BELONGS_TO]->(c:Category)
      RETURN 
        p.name AS name,
        p.price AS price,
        c.name AS category
      ORDER BY p.name
    `);

    const products = result.records.map((record) => ({
      name: record.get("name"),
      price: record.get("price"),
      category: record.get("category"),
    }));

    res.json(products);

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "Failed to fetch products",
    });

  } finally {
    await session.close();
  }
});

// Get single product
app.get("/api/products/:name", async (req, res) => {
  const session = driver.session();
  try {
    const result = await session.run(
      "MATCH (p:Product {name: $name}) RETURN p.name AS name, p.price AS price",
      { name: req.params.name }
    );
    if (result.records.length === 0) return res.status(404).json({ error: "Not found" });
    const r = result.records[0];
    res.json({ name: r.get("name"), price: r.get("price") });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch product" });
  } finally {
    await session.close();
  }
});

// "Customers who bought this also bought" — core graph query
app.get("/api/recommendations/:productName", async (req, res) => {
  const session = driver.session();
  try {
    const result = await session.run(
      `MATCH (p:Product {name: $name})<-[:PURCHASED]-(c:Customer)-[:PURCHASED]->(rec:Product)
       WHERE rec.name <> $name
       RETURN rec.name AS name, COUNT(*) AS score
       ORDER BY score DESC
       LIMIT 5`,
      { name: req.params.productName }
    );
    const recs = result.records.map((r) => ({
      name: r.get("name"),
      score: toNum(r.get("score")),
    }));
    res.json(recs);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch recommendations" });
  } finally {
    await session.close();
  }
});

/* ---------------- AUTH ---------------- */

// Signup
app.post("/api/auth/signup", async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: "All fields are required" });
  }

  const session = driver.session();
  try {
    const existing = await session.run(
      "MATCH (c:Customer {email: $email}) RETURN c",
      { email }
    );
    if (existing.records.length > 0) {
      return res.status(400).json({ error: "Email already registered" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    await session.run(
      "CREATE (c:Customer {name: $name, email: $email, password: $password})",
      { name, email, password: hashedPassword }
    );

    const token = jwt.sign({ email, name }, process.env.JWT_SECRET, { expiresIn: "7d" });
    res.json({ token, name, email });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Signup failed" });
  } finally {
    await session.close();
  }
});

// Login
app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password required" });
  }

  const session = driver.session();
  try {
    const result = await session.run(
      "MATCH (c:Customer {email: $email}) RETURN c",
      { email }
    );
    if (result.records.length === 0) {
      return res.status(400).json({ error: "Invalid email or password" });
    }

    const customer = result.records[0].get("c").properties;
    const match = await bcrypt.compare(password, customer.password);
    if (!match) {
      return res.status(400).json({ error: "Invalid email or password" });
    }

    const token = jwt.sign(
      { email: customer.email, name: customer.name },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );
    res.json({ token, name: customer.name, email: customer.email });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Login failed" });
  } finally {
    await session.close();
  }
});

/* ---------------- CART ---------------- */

// Add to cart
app.post("/api/cart/add", requireAuth, async (req, res) => {
  const { productName, quantity } = req.body;
  const session = driver.session();
  try {
    await session.run(
      `MATCH (c:Customer {email: $email}), (p:Product {name: $productName})
       MERGE (c)-[r:HAS_IN_CART]->(p)
       ON CREATE SET r.quantity = $quantity
       ON MATCH SET r.quantity = r.quantity + $quantity`,
      { email: req.user.email, productName, quantity: quantity || 1 }
    );
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to add to cart" });
  } finally {
    await session.close();
  }
});

// Get cart
app.get("/api/cart", requireAuth, async (req, res) => {
  const session = driver.session();
  try {
    const result = await session.run(
      `MATCH (c:Customer {email: $email})-[r:HAS_IN_CART]->(p:Product)
       RETURN p.name AS name, p.price AS price, r.quantity AS quantity`,
      { email: req.user.email }
    );
    const items = result.records.map((r) => ({
      name: r.get("name"),
      price: r.get("price"),
      quantity: toNum(r.get("quantity")),
    }));
    res.json(items);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch cart" });
  } finally {
    await session.close();
  }
});
// Remove from cart
app.post("/api/cart/remove", requireAuth, async (req, res) => {
  const { productName } = req.body;
  const session = driver.session();
  try {
    await session.run(
      `MATCH (c:Customer {email: $email})-[r:HAS_IN_CART]->(p:Product {name: $productName})
       DELETE r`,
      { email: req.user.email, productName }
    );
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to remove from cart" });
  } finally {
    await session.close();
  }
});
// Update cart item quantity
app.post("/api/cart/update", requireAuth, async (req, res) => {
  const { productName, quantity } = req.body;

  if (!productName || typeof quantity !== "number") {
    return res.status(400).json({ error: "productName and quantity are required" });
  }

  const session = driver.session();
  try {
    if (quantity < 1) {
      await session.run(
        `MATCH (c:Customer {email: $email})-[r:HAS_IN_CART]->(p:Product {name: $productName})
         DELETE r`,
        { email: req.user.email, productName }
      );
    } else {
      await session.run(
        `MATCH (c:Customer {email: $email})-[r:HAS_IN_CART]->(p:Product {name: $productName})
         SET r.quantity = $quantity`,
        { email: req.user.email, productName, quantity }
      );
    }
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to update cart" });
  } finally {
    await session.close();
  }
});


// Checkout
app.post("/api/cart/checkout", requireAuth, async (req, res) => {
  const session = driver.session();
  try {
    const cartResult = await session.run(
      `MATCH (c:Customer {email: $email})-[r:HAS_IN_CART]->(p:Product)
       RETURN p.name AS name, p.price AS price, r.quantity AS quantity`,
      { email: req.user.email }
    );

    if (cartResult.records.length === 0) {
      return res.status(400).json({ error: "Cart is empty" });
    }

    const items = cartResult.records.map((r) => ({
      name: r.get("name"),
      price: r.get("price"),
      quantity: toNum(r.get("quantity")),
    }));
    const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const orderId = `order_${Date.now()}`;

    await session.run(
      `MATCH (c:Customer {email: $email})
       CREATE (o:Order {id: $orderId, date: datetime(), total: $total})
       CREATE (c)-[:PLACED]->(o)`,
      { email: req.user.email, orderId, total }
    );

    for (const item of items) {
      await session.run(
        `MATCH (o:Order {id: $orderId}), (p:Product {name: $name})
         CREATE (o)-[:CONTAINS {quantity: $quantity, price: $price}]->(p)`,
        { orderId, name: item.name, quantity: item.quantity, price: item.price }
      );
    }

    await session.run(
      `MATCH (c:Customer {email: $email})-[r:HAS_IN_CART]->(:Product) DELETE r`,
      { email: req.user.email }
    );

    res.json({ orderId, total, items });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Checkout failed" });
  } finally {
    await session.close();
  }
});

// Order history
app.get("/api/orders", requireAuth, async (req, res) => {
  const session = driver.session();
  try {
    const result = await session.run(
      `MATCH (c:Customer {email: $email})-[:PLACED]->(o:Order)
       OPTIONAL MATCH (o)-[rel:CONTAINS]->(p:Product)
       RETURN o.id AS id, o.total AS total, o.date AS date,
              collect({name: p.name, quantity: rel.quantity, price: rel.price}) AS items
       ORDER BY o.date DESC`,
      { email: req.user.email }
    );
    const orders = result.records.map((r) => ({
      id: r.get("id"),
      total: r.get("total"),
      date: r.get("date")?.toString(),
      items: r.get("items"),
    }));
    res.json(orders);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch orders" });
  } finally {
    await session.close();
  }
});

/* ---------------- FAVORITES ---------------- */

// Add to favorites
app.post("/api/favorites/add", requireAuth, async (req, res) => {
  const { productName } = req.body;
  const session = driver.session();
  try {
    await session.run(
      `MATCH (c:Customer {email: $email}), (p:Product {name: $productName})
       MERGE (c)-[:FAVORITED]->(p)`,
      { email: req.user.email, productName }
    );
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to add favorite" });
  } finally {
    await session.close();
  }
});

// Remove from favorites
app.post("/api/favorites/remove", requireAuth, async (req, res) => {
  const { productName } = req.body;
  const session = driver.session();
  try {
    await session.run(
      `MATCH (c:Customer {email: $email})-[r:FAVORITED]->(p:Product {name: $productName})
       DELETE r`,
      { email: req.user.email, productName }
    );
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to remove favorite" });
  } finally {
    await session.close();
  }
});

// Get favorites
app.get("/api/favorites", requireAuth, async (req, res) => {
  const session = driver.session();
  try {
    const result = await session.run(
      `MATCH (c:Customer {email: $email})-[:FAVORITED]->(p:Product)
       RETURN p.name AS name, p.price AS price`,
      { email: req.user.email }
    );
    res.json(result.records.map((r) => ({ name: r.get("name"), price: r.get("price") })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch favorites" });
  } finally {
    await session.close();
  }
});

/* ---------------- START SERVER ---------------- */

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`🚀 Backend running on http://localhost:${PORT}`));