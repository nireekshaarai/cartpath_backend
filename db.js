import neo4j from "neo4j-driver";
import dotenv from "dotenv";
dotenv.config();

const driver = neo4j.driver(
  process.env.COGNO_URI,
  neo4j.auth.basic(process.env.COGNO_USER, process.env.COGNO_PASSWORD)
);

export default driver;