import { ReactNode } from "react"

interface SectionsProps {
    title: string
    description: string
    children: ReactNode
}

export default function Sections({title, description, children}: SectionsProps) {
    return(
        <div className="flex max-w-200 font-serif">
            <h1 className="text-bold text-2xl"> {title} </h1>
            <p className="text-lg"> {description} </p>
            {children}
        </div>
    )
}